export type MobileAppVariant = "student" | "parent";

export const APP_VARIANT: MobileAppVariant =
  process.env.EXPO_PUBLIC_APP_VARIANT === "parent" ? "parent" : "student";

export const IS_PARENT_APP = APP_VARIANT === "parent";

export const APP_VERSION = "1.0.5";

export const APP_DISPLAY_NAME = IS_PARENT_APP ? "Tri - Edu Parent" : "Tri - Edu";

export const APP_LOGIN_SUBTITLE = IS_PARENT_APP
  ? "Parent & Guardian Portal · Attendance, Marks & Notices"
  : "Sign in with your institute account";

export const APP_EMAIL_PLACEHOLDER = IS_PARENT_APP
  ? "parent@institute.org"
  : "student@institute.org";
