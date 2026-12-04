function write(level, event, details) {
    const entry = {
        timestamp: new Date().toISOString(),
        level,
        event,
    };

    function serializeError(error) {
        return {
            name: error.name,
            message: error.message,
            stack: error.stack,
            cause: error.cause instanceof Error ? serializeError(error.cause) : undefined,
        };
    }

    function serializeDetails(value) {
        if (value instanceof Error) {
            return serializeError(value);
        }
        if (Array.isArray(value)) {
            return value.map(serializeDetails);
        }
        if (value && typeof value === 'object') {
            return Object.fromEntries(
                Object.entries(value).map(([key, item]) => [key, serializeDetails(item)])
            );
        }
        return value;
    }

    if (details !== undefined) {
        if (details instanceof Error) {
            entry.error = serializeError(details);
        } else {
            entry.details = serializeDetails(details);
        }
    }

    const output = JSON.stringify(entry);
    if (level === 'error') {
        console.error(output);
    } else {
        console.log(output);
    }
}

module.exports = {
    info: (event, details) => write('info', event, details),
    error: (event, details) => write('error', event, details),
};
