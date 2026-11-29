declare module "subset-font" {
  interface SubsetFontOptions {
    readonly targetFormat?: "woff2" | "woff" | "truetype" | "sfnt";
    readonly preserveNameIds?: readonly number[];
    readonly variationAxes?: Readonly<Record<string, number | { readonly min: number; readonly max: number; readonly default?: number }>>;
  }
  export default function subsetFont(font: Uint8Array, text: string, options?: SubsetFontOptions): Promise<Buffer>;
}
