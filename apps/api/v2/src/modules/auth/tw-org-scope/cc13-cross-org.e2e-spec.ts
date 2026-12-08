/**
 * CC-13 API v2 surface (WC-TW-7c): real ApiAuthGuard, real API-key auth, two seeded tenants.
 * Tenant A's API key probes tenant B's booking, event type, webhook and org-scoped list
 * endpoints. Every probe must be refused or return nothing of B's; positive controls prove
 * the key works on A. Integration DB only, rows tagged cc13-<runId> and cleaned up.
 */
import { CAL_API_VERSION_HEADER, VERSION_2024_08_13, VERSION_2024_06_14 } from "@calcom/platform-constants";
import { prisma } from "@calcom/prisma";
import { INestApplication } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "@/app.module";
import { bootstrap } from "@/bootstrap";
import { seedCc13Tenants, type Cc13Seed } from "test/cc13-seed";

describe("CC-13 API v2 cross-org probes (WC-TW-7c)", () => {
  let app: INestApplication;
  let seed: Cc13Seed;
  let keyA: string;

  const auth = () => ({ Authorization: `Bearer cal_test_${seed.A.apiKey.raw}` });
  const refused = (status: number) => expect([400, 401, 403, 404]).toContain(status);

  beforeAll(async () => {
    seed = await seedCc13Tenants();
    keyA = seed.A.apiKey.raw;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    bootstrap(app as NestExpressApplication);
    await app.init();
  });

  afterAll(async () => {
    await seed?.cleanup();
    await app?.close();
  });

  it("control: key A is accepted (GET /v2/me)", async () => {
    const res = await request(app.getHttpServer()).get("/v2/me").set(auth());
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain(seed.B.owner.email);
  });

  it("control: A reads own event type", async () => {
    const res = await request(app.getHttpServer())
      .get(`/v2/event-types/${seed.A.eventType.id}`)
      .set(auth())
      .set(CAL_API_VERSION_HEADER, VERSION_2024_06_14);
    expect(res.status).toBe(200);
  });

  it("A cannot read B's event type", async () => {
    const res = await request(app.getHttpServer())
      .get(`/v2/event-types/${seed.B.eventType.id}`)
      .set(auth())
      .set(CAL_API_VERSION_HEADER, VERSION_2024_06_14);
    refused(res.status);
    expect(JSON.stringify(res.body)).not.toContain(seed.B.eventType.slug);
  });

  it("A cannot patch or delete B's event type", async () => {
    const patch = await request(app.getHttpServer())
      .patch(`/v2/event-types/${seed.B.eventType.id}`)
      .send({ title: "pwned" })
      .set(auth())
      .set(CAL_API_VERSION_HEADER, VERSION_2024_06_14);
    refused(patch.status);
    const del = await request(app.getHttpServer())
      .delete(`/v2/event-types/${seed.B.eventType.id}`)
      .set(auth())
      .set(CAL_API_VERSION_HEADER, VERSION_2024_06_14);
    refused(del.status);
    const row = await prisma.eventType.findUnique({ where: { id: seed.B.eventType.id } });
    expect(row).not.toBeNull();
    expect(row?.title).not.toBe("pwned");
  });

  it("A cannot cancel B's booking", async () => {
    const res = await request(app.getHttpServer())
      .post(`/v2/bookings/${seed.B.booking.uid}/cancel`)
      .send({ cancellationReason: "cc13" })
      .set(auth())
      .set(CAL_API_VERSION_HEADER, VERSION_2024_08_13);
    refused(res.status);
    const row = await prisma.booking.findUnique({ where: { uid: seed.B.booking.uid } });
    expect(row?.status).not.toBe("CANCELLED");
  });

  it("A's booking list holds none of B's bookings", async () => {
    const res = await request(app.getHttpServer())
      .get("/v2/bookings")
      .set(auth())
      .set(CAL_API_VERSION_HEADER, VERSION_2024_08_13);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain(seed.B.booking.uid);
  });

  it.failing("DEFECT CC13-D3: A cannot read B's booking by uid (GET /v2/bookings/:uid is uid-as-capability, org not checked)", async () => {
    const res = await request(app.getHttpServer())
      .get(`/v2/bookings/${seed.B.booking.uid}`)
      .set(auth())
      .set(CAL_API_VERSION_HEADER, VERSION_2024_08_13);
    refused(res.status);
  });

  it.failing("DEFECT CC13-D4: B's booking by uid leaks B user emails to A", async () => {
    const res = await request(app.getHttpServer())
      .get(`/v2/bookings/${seed.B.booking.uid}`)
      .set(auth())
      .set(CAL_API_VERSION_HEADER, VERSION_2024_08_13);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain(seed.B.owner.email);
    expect(body).not.toContain(seed.B.member.email);
    // eslint-disable-next-line no-console
    console.log(`CC13-D3 probe status=${res.status} keys=${Object.keys(res.body?.data ?? {}).join(",")}`);
  });

  it("A cannot read, edit or delete B's webhook", async () => {
    const get = await request(app.getHttpServer()).get(`/v2/webhooks/${seed.B.webhook.id}`).set(auth());
    refused(get.status);
    expect(JSON.stringify(get.body)).not.toContain("cc13.invalid");
    const patch = await request(app.getHttpServer())
      .patch(`/v2/webhooks/${seed.B.webhook.id}`)
      .send({ active: false })
      .set(auth());
    refused(patch.status);
    const del = await request(app.getHttpServer()).delete(`/v2/webhooks/${seed.B.webhook.id}`).set(auth());
    refused(del.status);
    expect(await prisma.webhook.findUnique({ where: { id: seed.B.webhook.id } })).not.toBeNull();
  });

  it("A's webhook list holds none of B's webhooks", async () => {
    const res = await request(app.getHttpServer()).get("/v2/webhooks").set(auth());
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain(seed.B.webhook.id);
  });

  it("A cannot create a webhook on B's event type", async () => {
    const res = await request(app.getHttpServer())
      .post(`/v2/event-types/${seed.B.eventType.id}/webhooks`)
      .send({ active: true, subscriberUrl: "https://cc13.invalid/x", triggers: ["BOOKING_CREATED"] })
      .set(auth());
    refused(res.status);
    expect(await prisma.webhook.count({ where: { eventTypeId: seed.B.eventType.id } })).toBe(0);
  });

  it("A cannot read B's schedule", async () => {
    const res = await request(app.getHttpServer())
      .get(`/v2/schedules/${seed.B.schedule.id}`)
      .set(auth())
      .set(CAL_API_VERSION_HEADER, "2024-06-11");
    refused(res.status);
  });
});
