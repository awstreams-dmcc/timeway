import type { ReactElement, Ref } from "react";
import React, { forwardRef } from "react";
import type { FieldValues, SubmitErrorHandler, SubmitHandler, UseFormReturn } from "react-hook-form";
import { FormProvider } from "react-hook-form";

import { getErrorFromUnknown } from "@calcom/lib/errors";

// Toast code (sonner + its CSS) loads only when a submit fails, so it is not in the booking
// page's first-load JS (WC-TW-6n-2).
const showErrorToast = (message: string) =>
  void import("../../toast").then(({ showToast }) => showToast(message, "error")).catch(() => undefined);

type FormProps<T extends FieldValues, TTransformed extends FieldValues = T> = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  form: UseFormReturn<T, any, TTransformed>;
  handleSubmit: SubmitHandler<TTransformed>;
  /** Called when client-side validation blocks submit (otherwise Save looks dead: no request, no message). */
  handleInvalid?: SubmitErrorHandler<T>;
} & Omit<
  JSX.IntrinsicElements["form"],
  "onSubmit"
>;

const PlainForm = <T extends FieldValues, TTransformed extends FieldValues = T>(
  props: FormProps<T, TTransformed>, ref: Ref<HTMLFormElement>) => {
  const { form, handleSubmit, handleInvalid, ...passThrough } = props;

  return (
    <FormProvider {...form}>
      <form
        ref={ref}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();

          form
            .handleSubmit(handleSubmit, handleInvalid)(event)
            .catch((err) => {
              // FIXME: Booking Pages don't have toast, so this error is never shown
              showErrorToast(`${getErrorFromUnknown(err).message}`);
            });
        }}
        {...passThrough}>
        {props.children}
      </form>
    </FormProvider>
  );
};

export const Form = forwardRef(PlainForm) as <T extends FieldValues, TTransformed extends FieldValues = T>(
  p: FormProps<T, TTransformed> & { ref?: Ref<HTMLFormElement> }
) => ReactElement;
