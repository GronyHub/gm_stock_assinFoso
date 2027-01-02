// The word for one task or rule on screen (1 Jan 2027). A standing rule (law_type 'standing' or 'app') says Rule; a scheduled task, fix task, weekly target or any other says Task.
export const lawWord = (t?: string | null) => (t === 'standing' || t === 'app' ? 'rule' : 'task')
export const lawWordCap = (t?: string | null) => (lawWord(t) === 'rule' ? 'Rule' : 'Task')
