export function passwordChecks(p1: string, p2: string) {
  return {
    length: p1.length >= 8,
    digit: /\d/.test(p1),
    same: p1.length > 0 && p1 === p2,
  };
}
