from drf_spectacular.extensions import OpenApiAuthenticationExtension


class EdTechTokenAuthenticationScheme(OpenApiAuthenticationExtension):
    target_class = "modules.identity.authentication.EdTechTokenAuthentication"
    name = "EdTechBearerOrCookieAuth"

    def get_security_definition(self, auto_schema):
        return {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "JWT",
            "description": "Mobile Bearer JWT or Web HttpOnly cookie + X-CSRFToken",
        }
