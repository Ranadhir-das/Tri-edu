from __future__ import annotations

from rest_framework import serializers

from modules.identity.models import AuthSession, User


class UserSummarySerializer(serializers.ModelSerializer):
    mfa_enabled = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "full_name",
            "phone_e164",
            "is_active",
            "is_email_verified",
            "is_platform_superadmin",
            "is_platform_support",
            "mfa_enabled",
            "last_login",
            "created_at",
        ]
        read_only_fields = fields

    def get_mfa_enabled(self, obj: User) -> bool:
        device = getattr(obj, "mfa_device", None)
        return bool(device and device.is_confirmed)


class LoginRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    device_name = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")


class MobileLoginRequestSerializer(LoginRequestSerializer):
    client_type = serializers.ChoiceField(
        choices=[AuthSession.ClientType.MOBILE_ANDROID, AuthSession.ClientType.MOBILE_IOS],
        default=AuthSession.ClientType.MOBILE_ANDROID,
    )


class MfaCodeSerializer(serializers.Serializer):
    code = serializers.CharField(min_length=6, max_length=32)


class RefreshTokenSerializer(serializers.Serializer):
    refresh_token = serializers.CharField(required=False, allow_blank=True)


class SelectMembershipSerializer(serializers.Serializer):
    membership_id = serializers.UUIDField()


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    token = serializers.CharField()
    new_password = serializers.CharField(write_only=True, min_length=10)


class InvitationAcceptSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    password = serializers.CharField(write_only=True, min_length=10)


class AuthSessionSerializer(serializers.ModelSerializer):
    is_current = serializers.SerializerMethodField()

    class Meta:
        model = AuthSession
        fields = [
            "id",
            "client_type",
            "device_name",
            "ip_address",
            "active_membership_id",
            "mfa_verified_at",
            "expires_at",
            "created_at",
            "is_current",
        ]
        read_only_fields = fields

    def get_is_current(self, obj: AuthSession) -> bool:
        current_id = self.context.get("current_session_id")
        return bool(current_id and obj.id == current_id)
