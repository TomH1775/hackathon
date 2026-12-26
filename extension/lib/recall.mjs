export function recall(text) {
  const result = [],
    seen = new Set()
  // Explicit pairs keep punctuation in the front or back of a card.
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/^Q:\s*(.+)\nA:\s*(.+)$/gim, '$1 :: $2')
    .split(/\n+/)
    .flatMap((line) => (line.includes('::') ? [line] : line.split(/(?<=[.!?])\s+/)))
  for (let line of lines) {
    line = line.trim().replace(/^(?:[-*•]|\d+[.)])\s*/, '')
    const pair = line.match(/^(.{1,500}?)\s*::\s*(.{1,1000})$/)
    if (pair) {
      const key = pair[1].trim().toLowerCase()
      if (key && pair[2].trim() && !seen.has(key)) {
        seen.add(key)
        result.push([pair[1].trim(), pair[2].trim()])
      }
      if (result.length === 12) break
      continue
    }
    if (
      /study guide|answer\s*key|scroll past|all units in|^unit\s*\d|^name\s*:|^page\s*\d|^click here|^directions\b/i.test(
        line,
      )
    )
      continue
    if (
      line.length < 6 ||
      line.length > 420 ||
      /https?:|^(?:submit|upload|click|turn in|due\b|download|points:|read pages|watch the video|attach|log in)/i.test(
        line,
      )
    )
      continue
    let q, a
    const definition =
      line.match(/^(.{2,65}?)\s+(?:is defined as|refers to|means|is|are|:|[-–—])\s+(.{4,})$/i) ||
      line.match(/^([^:]{2,55}):\s+(.{4,})$/)
    if (
      /\?$/.test(line) ||
      /^(find|prove|graph|determine|construct|simplify|evaluate|draw|show|write|explain|describe|compare|define|identify|list|discuss|calculate|solve|summarize|predict|evaluate|analyze)\b/i.test(
        line,
      )
    ) {
      q = line
      a = null
    } else if (definition) {
      q = 'Which term fits this description? ' + definition[2]
      a = definition[1]
    } else {
      const words = [...line.matchAll(/\b[A-Za-z][a-zA-Z-]{2,}\b/g)].filter(
        (m) =>
          !/^(the|and|that|your|this|their|with|from|write|assignment|complete|following|answer|questions|please|should|about|using|must|will|instructions|worksheet|during|these|each|into|through)$/i.test(
            m[0],
          ),
      )
      if (!words.length || line.split(/\s+/).length < 3) continue
      a = words.sort((x, y) => y[0].length - x[0].length)[0][0]
      q = line.replace(new RegExp('\\b' + a + '\\b', 'gi'), '_____')
    }
    if (!seen.has(q.toLowerCase())) {
      seen.add(q.toLowerCase())
      result.push([q, a])
    }
    if (result.length === 12) break
  }
  return result
}
