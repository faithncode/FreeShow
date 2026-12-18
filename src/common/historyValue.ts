// The values undo keeps when one value of some entries (like slides) is changed

// stands for "there was nothing here", which is put back by removing it
const MISSING = "__missing__"

export function pickSubValues(data: { [key: string]: any }, keys: string[], subkey: string) {
    const picked: { [key: string]: any } = {}
    keys.forEach((key) => (picked[key] = data[key]?.[subkey] === undefined ? MISSING : data[key][subkey]))
    return picked
}

export function setSubValue(target: any, subkey: string, value: any) {
    if (value === MISSING) delete target[subkey]
    else target[subkey] = value
}
