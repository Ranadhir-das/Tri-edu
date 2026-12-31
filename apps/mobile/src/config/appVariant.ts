export type MobileAppVariant = "student" | "parent";

export const APP_VARIANT: MobileAppVariant =
  process.env.EXPO_PUBLIC_APP_VARIANT === "parent" ? "parent" : "student";

export const IS_PARENT_APP = APP_VARIANT === "parent";

export const APP_VERSION = "1.1.0";
export const APP_VERSION_CODE = 7;

export const APP_DISPLAY_NAME = IS_PARENT_APP ? "Tri - Edu Parent" : "Tri - Edu";

export const APP_LOGIN_SUBTITLE = IS_PARENT_APP
  ? "Follow your child's attendance, marks, and institute notices"
  : "Classes, notes, exams, and results in one place";

export const APP_EMAIL_PLACEHOLDER = IS_PARENT_APP
  ? "parent@institute.org"
  : "student@institute.org";
