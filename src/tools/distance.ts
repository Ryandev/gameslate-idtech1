/*
 * Euclidean distance, the same to the last bit in every JavaScript engine: + - * / and sqrt are
 * exactly rounded by IEEE 754, Math.hypot isn't (V8 and QuickJS differ in the last digit). The
 * extractor runs natively in tests and in the core's QuickJS sandbox, and must decide identically
 * in both, e.g. which of two equally near pins a secret is described against.
 */
export function distance(dx: number, dy: number): number {
    return Math.sqrt(dx * dx + dy * dy);
}
