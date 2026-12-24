export function parseTripDateTime(value: string | null, end_of_day = false): Date | null {
    if (!value) return null;
    const legacy_date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (legacy_date) {
        const date = new Date(Number(legacy_date[1]), Number(legacy_date[2]) - 1, Number(legacy_date[3]));
        if (end_of_day) date.setHours(23, 59, 59, 999);
        return Number.isNaN(date.getTime()) ? null : date;
    }
    const has_tz = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(value);
    const normalized = !has_tz && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value)
        ? `${value.replace(' ', 'T')}Z`
        : value;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
}

export function formatTripDateTime(value: string | null, end_of_day = false): string {
    const date = parseTripDateTime(value, end_of_day);
    return date ? new Intl.DateTimeFormat(undefined, {
        month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
    }).format(date) : '';
}

export function formatCompactTripDateTime(value: string | null, end_of_day = false): string {
    const date = parseTripDateTime(value, end_of_day);
    return date ? new Intl.DateTimeFormat(undefined, {
        month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    }).format(date) : '';
}
