import { z } from "zod";

const vendorSchema = z.object({
  vendor: z.string(),
  displayName: z.string()
});
const manifestSchema = z.object({
  contributes: z.object({
    languageModelChatProviders: z.union([vendorSchema.transform(vendor => [vendor]), z.array(vendorSchema)])
  })
});

/** Each model vendor's name, as the extension that provides its models declares it in its `package.json`. */
export function editorVendorNames(manifests: readonly unknown[]) {
  return new Map(
    manifests.flatMap(manifest => {
      const parsed = manifestSchema.safeParse(manifest);
      return parsed.success
        ? parsed.data.contributes.languageModelChatProviders.map(
            ({ vendor, displayName }) => [vendor, displayName] as const
          )
        : [];
    })
  );
}
