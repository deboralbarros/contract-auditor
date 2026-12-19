/** ISO calendar date `YYYY-MM-DD`. Timezone-free and lexicographically comparable. */
export type IsoDate = string;
/** Money as an integer amount of cents (safe for JSON; never floats). */
export type Cents = number;

export interface DateInterval {
  from: IsoDate;
  to: IsoDate; // inclusive
}

/** A data-quality finding raised while normalising source data. Never thrown: always reported. */
export interface DataIssue {
  code:
    | 'INVALID_DATE'
    | 'SUSPENSION_UNPARSED'
    | 'TERMINATION_UNPARSED'
    | 'PRICE_OVERLAP'
    | 'PRICE_GAP'
    | 'PRICE_DUPLICATE_START';
  field: string;
  message: string;
}
