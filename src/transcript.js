export function removeTranscriptForRange(text, ranges, start, end) {
  const tokens = text.match(/\S+\s*/gu) || [];
  const total = ranges.reduce((sum, range) => sum + range.end - range.start, 0);
  if (!tokens.length || total <= 0) return text;

  const timeAt = (position) => {
    let offset = position * total;
    for (const range of ranges) {
      const length = range.end - range.start;
      if (offset <= length) return range.start + offset;
      offset -= length;
    }
    return ranges.at(-1).end;
  };

  return tokens
    .filter((_, index) => {
      const time = timeAt((index + 0.5) / tokens.length);
      return time < start || time >= end;
    })
    .join('')
    .trimEnd();
}
