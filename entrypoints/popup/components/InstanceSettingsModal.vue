<script setup lang="ts">
import {
    Modal,
    PrimaryButton,
    SecondaryButton,
    TextInput,
    InputLabel,
} from "@solidtime/ui";
import {
    endpoint,
    clientId,
    defaultEndpoint,
    defaultClientId,
    logout,
} from "../../utils/oauth";
import {
    getSelfHostedPlaneOrigin,
    normalizePlaneUrl,
    setSelfHostedPlaneOrigin,
} from "../../utils/selfHostedPlane";
import { useQueryClient } from "@tanstack/vue-query";
import { ref, watch } from "vue";

const props = defineProps({
    show: {
        type: Boolean,
        default: false,
    },
    maxWidth: {
        type: String,
        default: "2xl",
    },
    closeable: {
        type: Boolean,
        default: true,
    },
});

const emit = defineEmits(["close"]);

const queryClient = useQueryClient();

const tempEndpoint = ref(endpoint.value);
const tempClientId = ref(clientId.value);
const tempPlaneUrl = ref("");
const planeUrlError = ref("");

async function loadPlaneUrl() {
    tempPlaneUrl.value = await getSelfHostedPlaneOrigin();
    planeUrlError.value = "";
}
loadPlaneUrl();

// Discard unsaved edits from a previously closed modal
watch(
    () => props.show,
    (show) => {
        if (show) {
            tempEndpoint.value = endpoint.value;
            tempClientId.value = clientId.value;
            loadPlaneUrl();
        }
    },
);

const close = () => {
    emit("close");
};

function resetEndpoint() {
    tempEndpoint.value = defaultEndpoint;
}

function resetClientId() {
    tempClientId.value = defaultClientId;
}

async function submit() {
    const planeOrigin = normalizePlaneUrl(tempPlaneUrl.value);
    if (tempPlaneUrl.value.trim() && !planeOrigin) {
        planeUrlError.value =
            "Enter the full URL including http:// or https://, e.g. https://plane.example.com";
        return;
    }
    planeUrlError.value = "";
    await setSelfHostedPlaneOrigin(planeOrigin ?? "");

    // remove last character if it is a slash
    if (tempEndpoint.value[tempEndpoint.value.length - 1] === "/") {
        tempEndpoint.value = tempEndpoint.value.slice(0, -1);
    }
    const instanceChanged =
        endpoint.value !== tempEndpoint.value ||
        clientId.value !== tempClientId.value;
    endpoint.value = tempEndpoint.value;
    clientId.value = tempClientId.value;
    // Tokens and cached data belong to the previous instance
    if (instanceChanged) {
        logout(queryClient);
    }
    emit("close");
}
</script>

<template>
    <Modal
        :show="show"
        :maxWidth="maxWidth"
        :closeable="closeable"
        @close="close"
    >
        <div class="px-6 py-4">
            <div class="text-lg font-medium text-white" role="heading">
                Instance Settings
            </div>

            <div class="mt-4 text-sm text-muted">
                Configure your Solidtime instance endpoint and client ID. These
                settings are only needed if you're using a self-hosted instance.
            </div>

            <div class="mt-4 text-sm text-muted flex flex-col justify-center">
                <div class="flex items-center justify-between">
                    <InputLabel
                        for="instanceEndpoint"
                        value="Solidtime Instance Endpoint"
                    />
                    <button
                        v-if="tempEndpoint !== defaultEndpoint"
                        type="button"
                        class="text-xs font-semibold text-text-secondary opacity-70 hover:opacity-100 transition-opacity"
                        @click="resetEndpoint"
                    >
                        Reset to default
                    </button>
                </div>
                <TextInput
                    id="instanceEndpoint"
                    v-model="tempEndpoint"
                    name="instanceEndpoint"
                    type="text"
                    class="mt-2 block w-full"
                    required
                    @keydown.enter="submit()"
                />
            </div>

            <div class="mt-4 text-sm text-muted flex flex-col justify-center">
                <div class="flex items-center justify-between">
                    <InputLabel
                        for="clientId"
                        value="Solidtime Instance Client Id"
                    />
                    <button
                        v-if="tempClientId !== defaultClientId"
                        type="button"
                        class="text-xs font-semibold text-text-secondary opacity-70 hover:opacity-100 transition-opacity"
                        @click="resetClientId"
                    >
                        Reset to default
                    </button>
                </div>
                <TextInput
                    id="clientId"
                    v-model="tempClientId"
                    name="clientId"
                    type="text"
                    class="mt-2 block w-full"
                    required
                    @keydown.enter="submit()"
                />
            </div>

            <div class="mt-4 text-sm text-muted flex flex-col justify-center">
                <InputLabel
                    for="selfHostedPlaneUrl"
                    value="Self-hosted Plane URL (optional)"
                />
                <TextInput
                    id="selfHostedPlaneUrl"
                    v-model="tempPlaneUrl"
                    name="selfHostedPlaneUrl"
                    type="text"
                    placeholder="https://plane.example.com"
                    class="mt-2 block w-full"
                    @keydown.enter="submit()"
                />
                <div
                    v-if="planeUrlError"
                    class="mt-2 text-xs text-red-400"
                    role="alert"
                >
                    {{ planeUrlError }}
                </div>
                <div v-else class="mt-2 text-xs">
                    Shows the tracking button on your own Plane instance.
                    Reload open Plane tabs after saving.
                </div>
            </div>

        </div>

        <div
            class="flex flex-row justify-end px-6 py-4 border-t space-x-2 border-card-background-separator bg-default-background rounded-b-2xl text-end"
        >
            <SecondaryButton @click="close">Cancel</SecondaryButton>
            <PrimaryButton @click="submit">Save</PrimaryButton>
        </div>
    </Modal>
</template>
