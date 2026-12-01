/**
 * Small dense linear-algebra helpers used by the regression code. Matrices are number[][]
 * (row-major) for small k x k objects; tall data matrices are passed as arrays of columns.
 */

export type Mat = number[][];

/** Result of a Householder-QR least-squares solve of y ~ X (X given as columns). */
export interface QrLsResult {
  beta: Float64Array;
  /** (X'X)^{-1} = R^{-1} R^{-T}. */
  xtxInv: Mat;
}

/**
 * Least squares via Householder QR (no pivoting) on the n x k design X (array of k columns).
 * QR avoids squaring the condition number as the normal equations would.
 *
 * Rank check: column j is declared (numerically) collinear with columns 0..j-1 when
 * |R_jj| <= tol * ||x_j||, i.e. the part of x_j orthogonal to the earlier columns is a
 * negligible fraction of its norm. Throws on rank deficiency (we never silently drop columns).
 */
export function qrLeastSquares(cols: ArrayLike<number>[], y: ArrayLike<number>, tol = 1e-10, names?: string[]): QrLsResult {
  const k = cols.length;
  const n = y.length;
  if (k === 0) throw new Error("qrLeastSquares: design has no columns");
  if (n < k) throw new Error(`qrLeastSquares: n=${n} observations < k=${k} regressors`);
  const A: Float64Array[] = cols.map((c, j) => {
    if (c.length !== n) throw new Error(`qrLeastSquares: column ${j} length ${c.length} != ${n}`);
    return Float64Array.from(c);
  });
  const colNorm = A.map((c) => Math.sqrt(dot(c, c)));
  const b = Float64Array.from(y);
  const R: Mat = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let j = 0; j < k; j++) {
    const a = A[j];
    // Householder vector for a[j..n)
    let s = 0;
    for (let i = j; i < n; i++) s += a[i] * a[i];
    const normx = Math.sqrt(s);
    const label = names?.[j] ?? `#${j}`;
    if (!(colNorm[j] > 0) || normx <= tol * colNorm[j]) {
      throw new Error(`Rank-deficient design: column ${label} is (numerically) a linear combination of earlier columns or all zero`);
    }
    const alpha = a[j] > 0 ? -normx : normx;
    const v = new Float64Array(n - j);
    v[0] = a[j] - alpha;
    for (let i = j + 1; i < n; i++) v[i - j] = a[i];
    let vnorm2 = 0;
    for (let i = 0; i < v.length; i++) vnorm2 += v[i] * v[i];
    const applyH = (c: Float64Array) => {
      if (vnorm2 === 0) return;
      let d = 0;
      for (let i = j; i < n; i++) d += v[i - j] * c[i];
      const f = (2 * d) / vnorm2;
      for (let i = j; i < n; i++) c[i] -= f * v[i - j];
    };
    for (let jj = j; jj < k; jj++) applyH(A[jj]);
    applyH(b);
    for (let jj = j; jj < k; jj++) R[j][jj] = A[jj][j];
  }
  // back-substitute R beta = (Q'y)[0..k)
  const beta = new Float64Array(k);
  for (let i = k - 1; i >= 0; i--) {
    let s = b[i];
    for (let jj = i + 1; jj < k; jj++) s -= R[i][jj] * beta[jj];
    beta[i] = s / R[i][i];
  }
  // R^{-1} (upper triangular)
  const Rinv: Mat = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let i = 0; i < k; i++) {
    Rinv[i][i] = 1 / R[i][i];
    for (let jj = i + 1; jj < k; jj++) {
      let s = 0;
      for (let m = i; m < jj; m++) s += Rinv[i][m] * R[m][jj];
      Rinv[i][jj] = -s / R[jj][jj];
    }
  }
  const xtxInv: Mat = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let i = 0; i < k; i++)
    for (let jj = i; jj < k; jj++) {
      let s = 0;
      for (let m = jj; m < k; m++) s += Rinv[i][m] * Rinv[jj][m];
      xtxInv[i][jj] = s;
      xtxInv[jj][i] = s;
    }
  return { beta, xtxInv };
}

export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function matMul(A: Mat, B: Mat): Mat {
  const n = A.length, m = B[0].length, p = B.length;
  const C: Mat = Array.from({ length: n }, () => new Array<number>(m).fill(0));
  for (let i = 0; i < n; i++)
    for (let k = 0; k < p; k++) {
      const a = A[i][k];
      if (a === 0) continue;
      for (let j = 0; j < m; j++) C[i][j] += a * B[k][j];
    }
  return C;
}

export function transpose(A: Mat): Mat {
  return A[0].map((_, j) => A.map((row) => row[j]));
}

/** Lower-triangular Cholesky factor L with A = L L'. Throws if A is not (numerically) positive definite. */
export function cholesky(A: Mat): Mat {
  const n = A.length;
  const L: Mat = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const scale = Math.max(...A.map((r, i) => Math.abs(r[i])), 0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) {
        if (!(s > 1e-14 * scale)) throw new Error("cholesky: matrix is not positive definite (singular or indefinite covariance)");
        L[i][i] = Math.sqrt(s);
      } else L[i][j] = s / L[j][j];
    }
  }
  return L;
}

/** Inverse of a symmetric positive-definite matrix via Cholesky. */
export function invertSPD(A: Mat): Mat {
  const n = A.length;
  const L = cholesky(A);
  // invert L
  const Li: Mat = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    Li[i][i] = 1 / L[i][i];
    for (let j = 0; j < i; j++) {
      let s = 0;
      for (let k = j; k < i; k++) s -= L[i][k] * Li[k][j];
      Li[i][j] = s / L[i][i];
    }
  }
  // A^{-1} = L^{-T} L^{-1}
  const out: Mat = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = 0;
      for (let k = i; k < n; k++) s += Li[k][i] * Li[k][j];
      out[i][j] = s;
      out[j][i] = s;
    }
  return out;
}
