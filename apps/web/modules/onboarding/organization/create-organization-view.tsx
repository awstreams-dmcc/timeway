"use client";

import { useLocale } from "@calcom/lib/hooks/useLocale";
import { Button } from "@calcom/ui/components/button";
import { Label, TextField } from "@calcom/ui/components/form";
import { ImageUploader } from "@calcom/ui/components/image-uploader";
import { createOrganizationAction } from "app/(use-page-wrapper)/onboarding/organization/about/actions";
import { useRouter } from "next/navigation";
import { useState } from "react";

const slugify = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export const CreateOrganizationView = () => {
  const { t } = useLocale();
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [logo, setLogo] = useState("");
  const [errors, setErrors] = useState<{ name?: string; slug?: string; logo?: string; form?: string }>({});
  const [pending, setPending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setErrors({});
    try {
      const r = await createOrganizationAction({ name, slug, logoUrl: logo || null });
      if (r.ok) {
        router.push("/settings/organizations/profile");
        return;
      }
      const msg =
        r.code === "taken"
          ? t("org_slug_taken")
          : r.code === "required"
            ? t("name_required")
            : r.code === "too_large"
              ? t("org_logo_too_large")
              : r.code === "limit"
                ? t("org_limit_reached")
                : r.field === "logo" && r.code === "invalid"
                  ? t("org_logo_invalid")
                  : r.code === "unauthenticated"
                ? t("please_login_again")
                : t("org_slug_invalid");
      setErrors({ [r.field]: msg });
    } catch {
      setErrors({ form: t("something_went_wrong") });
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6 p-6">
      <div>
        <h1 className="text-emphasis text-xl font-semibold">{t("create_org")}</h1>
        <p className="text-subtle text-sm">{t("org_create_subtitle")}</p>
      </div>
      <form id="create-org-form" onSubmit={submit} className="flex flex-col gap-5">
        <TextField
          label={t("organization_name")}
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
        />
        {errors.name && <p className="text-error text-sm">{errors.name}</p>}
        <TextField
          label={t("organization_url")}
          name="slug"
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value.toLowerCase());
          }}
        />
        {errors.slug && (
          <p className="text-error text-sm" role="alert" data-testid="org-slug-error">
            {errors.slug}
          </p>
        )}
        <div className="flex flex-col gap-2">
          <Label>{t("organization_logo")} ({t("optional")})</Label>
          <ImageUploader
            target="logo"
            id="org-logo-upload"
            buttonMsg={t("upload_logo")}
            handleAvatarChange={setLogo}
            imageSrc={logo}
          />
          {errors.logo && <p className="text-error text-sm">{errors.logo}</p>}
        </div>
        {errors.form && <p className="text-error text-sm">{errors.form}</p>}
        <Button type="submit" color="primary" loading={pending} disabled={pending || !name.trim() || !slug}>
          {t("create_org")}
        </Button>
      </form>
    </div>
  );
};
