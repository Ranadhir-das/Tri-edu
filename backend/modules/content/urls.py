from django.urls import path

from modules.content.views import (
    FileAssetListView,
    FileDownloadStreamView,
    FileQuarantineReviewView,
    FileSignedDownloadGrantView,
    FileSignedDownloadResolveView,
    ResourceArchiveView,
    ResourceDetailView,
    ResourceListCreateView,
    ResourcePublishView,
    ResourceVersionCreateView,
    StorageUsageView,
    StudentOfflineManifestView,
    UploadIntentCompleteView,
    UploadIntentCreateView,
)

urlpatterns = [
    path("storage-usage", StorageUsageView.as_view(), name="content-storage-usage"),
    path("files", FileAssetListView.as_view(), name="content-files-list"),
    path("upload-intents", UploadIntentCreateView.as_view(), name="content-upload-intents"),
    path(
        "upload-intents/<uuid:intent_id>/upload",
        UploadIntentCompleteView.as_view(),
        name="content-upload-complete",
    ),
    path(
        "files/<uuid:file_asset_id>/quarantine-review",
        FileQuarantineReviewView.as_view(),
        name="content-file-quarantine-review",
    ),
    path(
        "files/<uuid:file_asset_id>/download",
        FileDownloadStreamView.as_view(),
        name="content-file-download",
    ),
    path(
        "files/<uuid:file_asset_id>/download-grant",
        FileSignedDownloadGrantView.as_view(),
        name="content-file-download-grant",
    ),
    path(
        "files/signed/<str:grant_token>",
        FileSignedDownloadResolveView.as_view(),
        name="content-file-signed-download",
    ),
    path("resources", ResourceListCreateView.as_view(), name="content-resources"),
    path("resources/<uuid:resource_id>", ResourceDetailView.as_view(), name="content-resource-detail"),
    path(
        "resources/<uuid:resource_id>/versions",
        ResourceVersionCreateView.as_view(),
        name="content-resource-versions",
    ),
    path(
        "resources/<uuid:resource_id>/publish",
        ResourcePublishView.as_view(),
        name="content-resource-publish",
    ),
    path(
        "resources/<uuid:resource_id>/archive",
        ResourceArchiveView.as_view(),
        name="content-resource-archive",
    ),
    path("offline-manifest", StudentOfflineManifestView.as_view(), name="content-offline-manifest"),
]
