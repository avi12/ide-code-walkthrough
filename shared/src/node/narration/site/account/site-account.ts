// Who is signed in at a site, as the site says it. It is personal: it is sealed with the sign-in it belongs to, goes with
// it, and is never logged or put in an error message
import { z } from "zod";

export const siteAccountSchema = z.object({
  /** The person's own. A site may put the address there for want of one, and an address is not shown. */
  name: z
    .string()
    .trim()
    .min(1)
    .regex(/^[^@]+$/u),
  /** Where the site keeps the account's own picture. */
  picture: z
    .url({ protocol: /^https$/u })
    .optional()
    .catch(undefined)
});
export type SiteAccount = z.infer<typeof siteAccountSchema>;
