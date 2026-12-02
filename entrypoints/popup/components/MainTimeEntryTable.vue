<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, onMounted, watch, watchEffect } from "vue";
import {
    TimeEntryGroupedTable,
    LoadingSpinner,
    TimeTrackerControls,
    TimeTrackerRunningInDifferentOrganizationOverlay,
} from "@solidtime/ui";
import {
    getLastWorkTimeEntry,
    queryKeys,
    useClientsQuery,
    useCurrentTimeEntrySync,
    useCurrentTimeEntryUpdateMutation,
    useProjectsQuery,
    useTagsQuery,
    useTasksQuery,
    useTimeEntriesDeleteMutation,
    useTimeEntriesUpdateMutation,
    useTimeEntryUpdateMutation,
    useTimer,
} from "@solidtime/composables";
import { apiClient } from "../../utils/api";
import {
    useMyMemberships,
    currentMembershipId,
    selectOrganization,
} from "../../utils/myMemberships";
import { useLiveTimer } from "../../utils/liveTimer";
import { dayjs } from "../../utils/dayjs";
import type {
    CreateClientBody,
    CreateProjectBody,
    CreateTimeEntryBody,
    TimeEntry,
    UpdateMultipleTimeEntriesChangeset,
} from "@solidtime/api";

const queryClient = useQueryClient();

// Use shared memberships state
const { currentOrganizationId, currentMembership } = useMyMemberships();

// Fetch the latest time entries
const { data: timeEntriesResponse } = useQuery({
    queryKey: ["timeEntries", currentOrganizationId],
    queryFn: async () => {
        const client = apiClient();
        return await client.getTimeEntries({
            params: { organization: currentOrganizationId.value! },
            queries: {
                member_id: currentMembership.value!.id,
                limit: 50,
                only_full_dates: "true",
            },
        });
    },
    enabled: computed(
        () => !!currentOrganizationId.value && !!currentMembership.value?.id,
    ),
});

const timeEntries = computed(() => timeEntriesResponse.value?.data ?? []);

// Every page of projects, tasks, tags and clients
const { projects } = useProjectsQuery();
const { tasks } = useTasksQuery();
const { tags } = useTagsQuery();
const { clients } = useClientsQuery();

// Mutations
async function createTag(name: string) {
    const client = apiClient();
    const response = await client.createTag(
        { name },
        { params: { organization: currentOrganizationId.value! } },
    );
    await queryClient.invalidateQueries({
        queryKey: queryKeys.tags(currentOrganizationId.value),
    });
    return response.data;
}

async function createProject(project: CreateProjectBody) {
    const client = apiClient();
    const response = await client.createProject(project, {
        params: { organization: currentOrganizationId.value! },
    });
    await queryClient.invalidateQueries({
        queryKey: queryKeys.projects(currentOrganizationId.value),
    });
    return response.data;
}

async function createClient(clientData: CreateClientBody) {
    const client = apiClient();
    const response = await client.createClient(clientData, {
        params: { organization: currentOrganizationId.value! },
    });
    await queryClient.invalidateQueries({
        queryKey: queryKeys.clients(currentOrganizationId.value),
    });
    return response.data;
}

const timeEntryUpdate = useTimeEntryUpdateMutation();
const timeEntriesUpdate = useTimeEntriesUpdateMutation();
const timeEntriesDelete = useTimeEntriesDeleteMutation();

function createTimeEntry(entry: Omit<CreateTimeEntryBody, "member_id">) {
    timeEntryCreate.mutate({
        ...entry,
        member_id: currentMembershipId.value,
    } as CreateTimeEntryBody);
}

function updateTimeEntry(entry: TimeEntry) {
    timeEntryUpdate.mutate(entry);
}

function updateTimeEntries(ids: string[], changes: Partial<TimeEntry>) {
    timeEntriesUpdate.mutate({
        ids,
        changes: changes as UpdateMultipleTimeEntriesChangeset,
    });
}

function deleteTimeEntries(entries: TimeEntry[]) {
    if (entries.length > 0) {
        timeEntriesDelete.mutate(entries);
    }
}

const selectedTimeEntries = computed({
    get: () => [],
    set: () => {},
});

const currency = computed(
    () => currentMembership.value?.organization?.currency ?? "USD",
);
const organizationBillableRate = computed(
    () =>
        (currentMembership.value?.organization?.billable_rate as
            | number
            | null) ?? null,
);
const canCreateProject = computed(() => {
    const role = currentMembership.value?.role;
    return role === "admin" || role === "owner" || role === "manager";
});

// Timer state
const { liveTimer, startLiveTimer, stopLiveTimer } = useLiveTimer();
const {
    currentTimeEntry,
    lastTimeEntry,
    isActive,
    stopTimer,
    startTimer,
    timeEntryCreate,
} = useTimer();

// Keeps the running entry in sync with the server, e.g. when it was started
// or stopped in another app
useCurrentTimeEntrySync();

// Continue uses the latest work entry, never a break started elsewhere
watch(
    () => timeEntriesResponse.value,
    () => {
        const lastWork = getLastWorkTimeEntry(
            timeEntriesResponse.value?.data ?? [],
        );
        if (lastWork) {
            lastTimeEntry.value = { ...lastWork };
        }
    },
);

// Watch for active state changes and manage live timer
watchEffect(() => {
    if (isActive.value) {
        startLiveTimer();
    } else {
        stopLiveTimer();
    }
});

onMounted(async () => {
    liveTimer.value = dayjs().utc();
});

const currentTimeEntryUpdateMutation = useCurrentTimeEntryUpdateMutation();

function updateCurrentTimeEntry() {
    if (currentTimeEntry.value?.id) {
        currentTimeEntryUpdateMutation.mutate(currentTimeEntry.value);
    }
}

function switchOrganization() {
    selectOrganization(currentTimeEntry.value.organization_id);
}
</script>

<template>
    <div class="w-full h-full bg-default-background flex flex-col">
        <div
            v-if="timeEntries && projects && tasks && tags && clients"
            class="flex flex-col h-full"
        >
            <!-- Time Tracker Controls -->
            <div class="p-2 border-b border-border-primary relative">
                <TimeTrackerRunningInDifferentOrganizationOverlay
                    v-if="
                        currentTimeEntry.organization_id &&
                        currentTimeEntry.organization_id !==
                            currentOrganizationId
                    "
                    @switch-organization="switchOrganization"
                />
                <TimeTrackerControls
                    v-model:currentTimeEntry="currentTimeEntry"
                    v-model:liveTimer="liveTimer"
                    :tags="tags"
                    :enableEstimatedTime="false"
                    :canCreateProject="canCreateProject"
                    :createProject="createProject"
                    :createClient="createClient"
                    :tasks="tasks"
                    :clients="clients"
                    :projects="projects"
                    :createTag="createTag"
                    :isActive="isActive"
                    :currency="currency"
                    :organizationBillableRate="organizationBillableRate"
                    :timeEntries="timeEntries"
                    @start-live-timer="startLiveTimer"
                    @stop-live-timer="stopLiveTimer"
                    @start-timer="startTimer"
                    @stop-timer="stopTimer"
                    @update-time-entry="updateCurrentTimeEntry"
                />
            </div>

            <!-- Time Entries List -->
            <div class="flex-1 overflow-y-auto">
                <TimeEntryGroupedTable
                    v-model:selected="selectedTimeEntries"
                    :timeEntries="timeEntries"
                    :projects="projects"
                    :tasks="tasks"
                    :tags="tags"
                    :clients="clients"
                    :createTag="createTag"
                    :updateTimeEntry="updateTimeEntry"
                    :updateTimeEntries="updateTimeEntries"
                    :deleteTimeEntries="deleteTimeEntries"
                    :createTimeEntry="createTimeEntry"
                    :createProject="createProject"
                    :createClient="createClient"
                    :currency="currency"
                    :organizationBillableRate="organizationBillableRate"
                    :enableEstimatedTime="false"
                    :canCreateProject="canCreateProject"
                />
            </div>
        </div>
        <div v-else class="flex items-center justify-center h-full">
            <div class="flex flex-col items-center">
                <LoadingSpinner class="ml-0 mr-0" />
                <span class="py-3 font-medium text-sm text-muted text-center"
                    >Loading time entries...</span
                >
            </div>
        </div>
    </div>
</template>
