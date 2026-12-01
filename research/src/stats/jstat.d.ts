/**
 * Minimal type declarations for the parts of `jstat` (v1.9.x, CommonJS) used by src/stats.
 * jstat ships no types; only the functions actually called are declared here.
 */
declare module "jstat" {
  interface JStatStatic {
    /** Regularized incomplete beta function I_x(a, b). */
    ibeta(x: number, a: number, b: number): number;
    /** Regularized lower incomplete gamma P(a, x). */
    lowRegGamma(a: number, x: number): number;
    /** log Gamma(x). */
    gammaln(x: number): number;
    normal: {
      cdf(x: number, mean: number, sd: number): number;
      inv(p: number, mean: number, sd: number): number;
    };
    studentt: { cdf(x: number, dof: number): number; inv(p: number, dof: number): number };
    centralF: { cdf(x: number, df1: number, df2: number): number };
    chisquare: { cdf(x: number, dof: number): number };
  }
  const jStat: JStatStatic;
  export default jStat;
}
