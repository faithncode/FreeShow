/**
 * Outputs and inputs are picked by deviceHandle, but not every device reports one
 * (the picker then gets an empty value), so name those after the model instead
 */
export function withDeviceHandles<T extends { displayName?: string; modelName?: string; deviceHandle?: string }>(devices: T[]): T[] {
    const seen: { [key: string]: number } = {}

    return devices.map((device) => {
        if (device.deviceHandle) return device

        const name = device.displayName || device.modelName || "device"
        seen[name] = (seen[name] || 0) + 1
        return { ...device, deviceHandle: `name:${name}${seen[name] > 1 ? `#${seen[name]}` : ""}` }
    })
}
