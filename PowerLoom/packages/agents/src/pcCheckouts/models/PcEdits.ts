/** What a reader does with the uncommitted edits of a winning PC checkout: read them as a snapshot commit (a review), or leave them where they are for a builder that
 *  builds the checkout's folder itself (Autotest through DevHub). */
export type PcEdits = "snapshot" | "asIs";
