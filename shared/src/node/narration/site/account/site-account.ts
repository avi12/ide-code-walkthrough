// Who is signed in at a site, as the site says it. It is personal: it is sealed with the sign-in it belongs to, goes with
// it, and is never logged or put in an error message
import { z } from "zod";

const textSchema = z.string().trim().min(1).optional().catch(undefined);

export const siteAccountSchema = z.object({
  email: textSchema,
  name: textSchema,
  /** Where the site keeps the account's own picture. */
  picture: z
    .url({ protocol: /^https$/u })
    .optional()
    .catch(undefined)
});
export type SiteAccount = z.infer<typeof siteAccountSchema>;

/** What tells one account from another: its address or, where there is none, its name. */
export function accountLabel({ email, name }: SiteAccount) {
  return email ?? name;
}
