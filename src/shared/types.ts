// Data shared between the browser and Worker.
export type Label = 'confirmed' | 'unclear' | 'missing'
export type Category =
  | 'pages'
  | 'features'
  | 'content'
  | 'deadline'
  | 'budget'
  | 'done'
  | 'hosting'
  | 'upkeep'
export type Point = {
  id: string
  category: Category
  text: string
  label: Label
  quote: string | null
  editedByUser: boolean
}
export type Option = {
  id: 'A' | 'B'
  name: string
  includes: string[]
  notIncluded: string[]
}
export type Change = {
  pointId: string
  oldValue: string
  newValue: string
  quote: string
}
export type Conflict = { pointIds: string[]; reason: string }
export type Draft = {
  message: string
  points: Point[]
  unused: string[]
  options: Option[]
  chosen: 'A' | 'B' | null
  reply: string
  changes: Change[]
  conflicts: Conflict[]
}
export type Session = Draft & {
  prompts?: (string | { text: string; pointId: string })[]
  approvedOn?: string
}
