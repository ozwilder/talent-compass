const validDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00`).getTime())

export function calculateTenureMonths(positionStartDate: string, today = new Date()) {
  if (!validDate(positionStartDate)) return null
  const [year, month, day] = positionStartDate.split('-').map(Number)
  let months = (today.getFullYear() - year) * 12 + today.getMonth() - (month - 1)
  if (today.getDate() < day) months -= 1
  return Math.max(0, months)
}

export function positionStartDateForMonths(months: number, today = new Date()) {
  if (!Number.isInteger(months) || months < 0) {
    throw new Error('Months in position must be a non-negative whole number.')
  }
  const targetMonth = new Date(Date.UTC(today.getFullYear(), today.getMonth() - months, 1))
  const lastDay = new Date(Date.UTC(
    targetMonth.getUTCFullYear(),
    targetMonth.getUTCMonth() + 1,
    0,
  )).getUTCDate()
  const day = Math.min(today.getDate(), lastDay)
  return [
    targetMonth.getUTCFullYear(),
    String(targetMonth.getUTCMonth() + 1).padStart(2, '0'),
    String(day).padStart(2, '0'),
  ].join('-')
}

export function tenureMonthsFor(person: { tenureMonths: number | null; positionStartDate?: string }) {
  return person.positionStartDate
    ? calculateTenureMonths(person.positionStartDate)
    : person.tenureMonths
}
