"use server";

import { getRepository } from "@/lib/data";
import {
  initialSubscribeState,
  parseSubscribeInput,
  subscribeInputFromFormData,
  type SubscribeFormState,
} from "@/lib/validate";

export async function subscribeAction(
  _previous: SubscribeFormState,
  formData: FormData,
): Promise<SubscribeFormState> {
  const parsed = parseSubscribeInput(subscribeInputFromFormData(formData));
  if (!parsed.ok) {
    return { status: "error", fieldErrors: parsed.fieldErrors };
  }

  try {
    const result = await getRepository().createSubscriber(parsed.value);
    if (!result.ok && result.reason === "duplicate_email") {
      return {
        status: "error",
        fieldErrors: { email: "כתובת האימייל כבר רשומה להתראות." },
      };
    }
    if (!result.ok) {
      return {
        status: "error",
        fieldErrors: { areaIds: "אחד האזורים שנבחרו אינו מוכר." },
      };
    }

    return {
      status: "success",
      fieldErrors: {},
      name: result.subscriber.name,
      email: result.subscriber.email,
      areaCount: result.preferences.length,
    };
  } catch (error) {
    console.error("[receiver-properties] subscribe failed", error);
    return {
      ...initialSubscribeState,
      status: "error",
      message: "לא הצלחנו לשמור את ההרשמה. נסו שוב בעוד רגע.",
    };
  }
}
