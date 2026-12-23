export interface ScaffoldOptions {
  /** Absolute path of the create-* package that owns the template. */
  packageRoot: string;
  /** Starter directory used as fallback inside the monorepo. */
  starterName?: string;
  /** create-* package whose `template/` directory should be reused. */
  templatePackage?: string;
  /** Metadata written to `quoravel.preset.json` and the generated README. */
  preset?: Record<string, unknown>;
  /** Directory (relative to the package) copied over the template. */
  overlay?: string;
  /** CLI arguments. Defaults to `process.argv.slice(2)`.
   *  Supports `--install`, `--frontend` and `--backend` (stack selection). */
  args?: string[];
  /** Usage line shown when the target name is missing. */
  usage?: string;
  /** Print the migrate step in the next-steps output. Default `true`. */
  migrate?: boolean;
}

export declare class ScaffoldError extends Error {}

export declare function scaffold(options: ScaffoldOptions): Promise<string>;
