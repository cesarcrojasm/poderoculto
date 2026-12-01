export const BRACELET_POSITION_GAP = 0.075

export function repositionBraceletElement(elements, movingKey, nextPosition, gap = BRACELET_POSITION_GAP) {
  const minimumGap = Math.max(0, Number.isFinite(gap) ? gap : BRACELET_POSITION_GAP)
  const ordered = elements
    .map((element) => ({ ...element, position: Math.max(0, Math.min(1, Number(element.position) || 0)) }))
    .sort((a, b) => a.position - b.position || String(a.key).localeCompare(String(b.key)))
  const moving = ordered.find((element) => element.key === movingKey)
  if (!moving) return ordered

  const previousPosition = moving.position
  const requestedPosition = Math.max(0, Math.min(1, Number.isFinite(nextPosition) ? nextPosition : previousPosition))
  const direction = Math.sign(requestedPosition - previousPosition)
  let movingIndex = ordered.indexOf(moving)

  while (direction > 0 && movingIndex < ordered.length - 1 && requestedPosition >= ordered[movingIndex + 1].position) {
    const neighbor = ordered[movingIndex + 1]
    const previousSlot = moving.position
    moving.position = neighbor.position
    neighbor.position = previousSlot
    ordered[movingIndex] = neighbor
    ordered[movingIndex + 1] = moving
    movingIndex += 1
  }

  while (direction < 0 && movingIndex > 0 && requestedPosition <= ordered[movingIndex - 1].position) {
    const neighbor = ordered[movingIndex - 1]
    const previousSlot = moving.position
    moving.position = neighbor.position
    neighbor.position = previousSlot
    ordered[movingIndex] = neighbor
    ordered[movingIndex - 1] = moving
    movingIndex -= 1
  }

  let targetPosition = requestedPosition
  if (direction > 0 && movingIndex < ordered.length - 1) {
    targetPosition = Math.min(targetPosition, ordered[movingIndex + 1].position - minimumGap)
  } else if (direction < 0 && movingIndex > 0) {
    targetPosition = Math.max(targetPosition, ordered[movingIndex - 1].position + minimumGap)
  }

  const minimum = movingIndex * minimumGap
  const maximum = 1 - (ordered.length - movingIndex - 1) * minimumGap
  moving.position = Math.max(minimum, Math.min(maximum, targetPosition))

  for (let index = movingIndex - 1; index >= 0; index -= 1) {
    const lowerBound = index * minimumGap
    const upperBound = ordered[index + 1].position - minimumGap
    ordered[index].position = Math.max(lowerBound, Math.min(ordered[index].position, upperBound))
  }

  for (let index = movingIndex + 1; index < ordered.length; index += 1) {
    const lowerBound = ordered[index - 1].position + minimumGap
    const upperBound = 1 - (ordered.length - index - 1) * minimumGap
    ordered[index].position = Math.min(upperBound, Math.max(ordered[index].position, lowerBound))
  }

  return ordered
}
