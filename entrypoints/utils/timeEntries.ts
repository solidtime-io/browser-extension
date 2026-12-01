import { apiClient } from './api'
import type {
    CreateTimeEntryBody,
    TimeEntry,
    TimeEntryResponse,
    UpdateMultipleTimeEntriesChangeset,
} from '@solidtime/api'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { useMyMemberships } from './myMemberships'

export const emptyTimeEntry = {
    id: '',
    description: null,
    user_id: '',
    start: '',
    end: null,
    duration: null,
    task_id: null,
    project_id: null,
    tags: [],
    billable: false,
    organization_id: '',
} as TimeEntry

const offlineUuidStore = {} as Record<string, string>

function resolveId(id: string) {
    return offlineUuidStore[id] ?? id
}

export function getCurrentTimeEntry() {
    const client = apiClient()
    return client.getMyActiveTimeEntry({})
}

export function useTimeEntryStopMutation() {
    const queryClient = useQueryClient()

    return useMutation({
        scope: {
            id: 'timeEntry',
        },
        mutationFn: (timeEntry: TimeEntry) => {
            if (!timeEntry.organization_id) {
                throw new Error('No organization id on time entry - stop time entry')
            }
            if (timeEntry.id === '') {
                throw new Error('No time entry id - stop time entry')
            }
            timeEntry.id = resolveId(timeEntry.id)
            const client = apiClient()
            return client.updateTimeEntry(
                { ...timeEntry },
                {
                    params: {
                        organization: timeEntry.organization_id,
                        timeEntry: timeEntry.id,
                    },
                }
            )
        },
        onMutate: async (timeEntry: TimeEntry) => {
            const timeEntriesQueryKey = ['timeEntries', timeEntry.organization_id]

            await queryClient.cancelQueries({ queryKey: timeEntriesQueryKey })
            await queryClient.cancelQueries({ queryKey: ['currentTimeEntry'] })

            const previousTimeEntries =
                queryClient.getQueryData<TimeEntryResponse>(timeEntriesQueryKey)

            queryClient.setQueryData<TimeEntryResponse>(timeEntriesQueryKey, (old) => {
                if (!old) {
                    return old
                }
                return {
                    ...old,
                    data: [timeEntry, ...old.data.filter((entry) => entry.id !== timeEntry.id)],
                }
            })
            // Only clear the active entry if the cache still holds the entry
            // being stopped — a follow-up create may have already written its
            // optimistic entry here
            queryClient.setQueryData(['currentTimeEntry'], (old: unknown) => {
                // The cache holds either a raw entry or a { data: entry } response
                const oldEntry = (
                    old && typeof old === 'object' && 'data' in old
                        ? (old as { data: TimeEntry }).data
                        : old
                ) as TimeEntry | undefined
                if (oldEntry?.id && oldEntry.id !== timeEntry.id) {
                    return old
                }
                return emptyTimeEntry
            })

            return { previousTimeEntries, timeEntriesQueryKey }
        },
        onError: (_error, _timeEntry, context) => {
            if (context?.previousTimeEntries) {
                queryClient.setQueryData(context.timeEntriesQueryKey, context.previousTimeEntries)
            }
        },
        onSettled: (_data, _error, timeEntry) => {
            queryClient.invalidateQueries({
                queryKey: ['timeEntries', timeEntry.organization_id],
            })
            queryClient.invalidateQueries({ queryKey: ['currentTimeEntry'] })
        },
    })
}

export function useTimeEntryUpdateMutation() {
    const queryClient = useQueryClient()
    const { currentOrganizationId } = useMyMemberships()

    return useMutation({
        scope: {
            id: 'timeEntry',
        },
        mutationFn: (timeEntry: TimeEntry) => {
            if (!timeEntry.organization_id) {
                throw new Error('No organization id on time entry - update time entry')
            }
            if (timeEntry.id === '') {
                throw new Error('No time entry id - update time entry')
            }
            timeEntry.id = resolveId(timeEntry.id)
            const client = apiClient()
            return client.updateTimeEntry(timeEntry, {
                params: {
                    organization: timeEntry.organization_id,
                    timeEntry: timeEntry.id,
                },
            })
        },
        onMutate: async (variables: TimeEntry) => {
            await queryClient.cancelQueries({ queryKey: ['timeEntries', currentOrganizationId] })
            queryClient.setQueryData<TimeEntryResponse>(
                ['timeEntries', currentOrganizationId],
                (old) => {
                    if (!old) return old
                    return {
                        ...old,
                        data: old.data.map((entry) =>
                            entry.id === variables.id ? { ...variables } : entry
                        ),
                    }
                }
            )
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ['timeEntries', currentOrganizationId] })
            // The edited entry may be the running one
            queryClient.invalidateQueries({ queryKey: ['currentTimeEntry'] })
        },
    })
}

export function useTimeEntriesUpdateMutation() {
    const queryClient = useQueryClient()
    const { currentOrganizationId } = useMyMemberships()

    return useMutation({
        scope: {
            id: 'timeEntry',
        },
        mutationFn: (changes: { ids: string[]; changes: UpdateMultipleTimeEntriesChangeset }) => {
            if (currentOrganizationId.value === null) {
                throw new Error('No current organization id - update time entries')
            }
            const client = apiClient()
            return client.updateMultipleTimeEntries(
                {
                    ids: changes.ids.map(resolveId),
                    changes: changes.changes,
                },
                {
                    params: {
                        organization: currentOrganizationId.value,
                    },
                }
            )
        },
        onMutate: async ({ ids, changes }) => {
            await queryClient.cancelQueries({ queryKey: ['timeEntries', currentOrganizationId] })
            queryClient.setQueryData<TimeEntryResponse>(
                ['timeEntries', currentOrganizationId],
                (old) => {
                    if (!old) return old
                    return {
                        ...old,
                        data: old.data.map((entry) =>
                            ids.includes(entry.id) ? ({ ...entry, ...changes } as TimeEntry) : entry
                        ),
                    }
                }
            )
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ['timeEntries', currentOrganizationId] })
            queryClient.invalidateQueries({ queryKey: ['currentTimeEntry'] })
        },
    })
}

export function useTimeEntriesDeleteMutation() {
    const queryClient = useQueryClient()
    const { currentOrganizationId } = useMyMemberships()

    return useMutation({
        scope: {
            id: 'timeEntry',
        },
        mutationFn: (timeEntries: TimeEntry[]) => {
            const organizationId = timeEntries[0]?.organization_id
            if (!organizationId) {
                throw new Error('No organization id on time entry - delete time entries')
            }
            const client = apiClient()
            return client.deleteTimeEntries(undefined, {
                queries: {
                    ids: timeEntries.map((timeEntry) => resolveId(timeEntry.id)),
                },
                params: {
                    organization: organizationId,
                },
            })
        },
        onMutate: async (timeEntries: TimeEntry[]) => {
            await queryClient.cancelQueries({ queryKey: ['timeEntries', currentOrganizationId] })
            const ids = timeEntries.map((timeEntry) => timeEntry.id)
            queryClient.setQueryData<TimeEntryResponse>(
                ['timeEntries', currentOrganizationId],
                (old) => {
                    if (!old) return old
                    return { ...old, data: old.data.filter((entry) => !ids.includes(entry.id)) }
                }
            )
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ['timeEntries', currentOrganizationId] })
            // A deleted entry may be the running one
            queryClient.invalidateQueries({ queryKey: ['currentTimeEntry'] })
        },
    })
}

export function useCurrentTimeEntryUpdateMutation() {
    const queryClient = useQueryClient()
    const { currentOrganizationId } = useMyMemberships()

    return useMutation({
        scope: {
            id: 'timeEntry',
        },
        mutationFn: (timeEntry: TimeEntry) => {
            if (!timeEntry.organization_id) {
                throw new Error('No organization id on time entry - update time entry')
            }
            if (timeEntry.id === '') {
                throw new Error('No time entry id - update time entry')
            }
            timeEntry.id = resolveId(timeEntry.id)
            const client = apiClient()
            return client.updateTimeEntry(timeEntry, {
                params: {
                    organization: timeEntry.organization_id,
                    timeEntry: timeEntry.id,
                },
            })
        },
        onMutate: async (variables) => {
            await queryClient.cancelQueries({ queryKey: ['currentTimeEntry'] })
            const optimisticTimeEntry = { data: { ...variables } }
            queryClient.setQueryData(['currentTimeEntry'], () => optimisticTimeEntry)
            return { optimisticTimeEntry }
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ['timeEntries', currentOrganizationId] })
            queryClient.invalidateQueries({ queryKey: ['currentTimeEntry'] })
        },
    })
}

export function useTimeEntryCreateMutation() {
    const queryClient = useQueryClient()
    const { currentOrganizationId } = useMyMemberships()

    return useMutation({
        scope: {
            id: 'timeEntry',
        },
        mutationFn: (timeEntry: CreateTimeEntryBody) => {
            if (currentOrganizationId.value === null) {
                throw new Error('No current organization id - create time entry')
            }
            const client = apiClient()
            return client.createTimeEntry(timeEntry, {
                params: {
                    organization: currentOrganizationId.value,
                },
            })
        },
        onMutate: async (variables) => {
            await queryClient.cancelQueries({ queryKey: ['currentTimeEntry'] })
            // Reuse the caller's optimistic id so the entry is stoppable before the POST settles
            const callerId = (variables as { id?: string }).id
            const optimisticTimeEntry = {
                data: {
                    ...variables,
                    organization_id: currentOrganizationId.value,
                    id: callerId && callerId !== '' ? callerId : self.crypto.randomUUID(),
                },
            }
            // Entries created from the list (e.g. "continue") are not running
            // timers when they have an end
            if (!variables.end) {
                queryClient.setQueryData(['currentTimeEntry'], () => optimisticTimeEntry)
            }
            return { optimisticTimeEntry }
        },
        onSuccess: (data, _, context) => {
            offlineUuidStore[context.optimisticTimeEntry.data.id] = data.data.id
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ['timeEntries', currentOrganizationId] })
            queryClient.invalidateQueries({ queryKey: ['currentTimeEntry'] })
        },
    })
}
