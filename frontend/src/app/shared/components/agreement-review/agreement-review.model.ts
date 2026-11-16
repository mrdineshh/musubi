/** The agreement as a page, for reading and commenting (built by the server from the same text as the PDF). */
export interface AgreementSegment { text: string; bold: boolean; italic: boolean; link: boolean; }

/** A row of a table; key is set when the row can be commented on by itself (a product in a schedule). */
export interface AgreementRow { key: string | null; label: string | null; cells: string[]; header: boolean; total: boolean; }

export type AgreementPartKind =
  | 'TITLE' | 'SUBTITLE' | 'HEADING' | 'SUBHEADING' | 'CLAUSE' | 'SUBCLAUSE' | 'PARAGRAPH' | 'TABLE' | 'BOX' | 'SCHEDULE' | 'SIGNATURES';

export interface AgreementPart {
  key: string;
  kind: AgreementPartKind;
  number: string | null;
  label: string;
  runs: AgreementSegment[] | null;
  rows: AgreementRow[] | null;
  commentable: boolean;
}

/** One side's signature as it stands (customer first, then Econz), for the signature block. */
export interface SignatureMark { signed: boolean; type: 'DRAWN' | 'TYPED' | 'UPLOADED' | null; text: string | null; image: string | null; signedAt: string | null; }

export type CommentSide = 'CUSTOMER' | 'ECONZ';

export interface ReviewComment {
  id: string;
  round: number;
  anchorKey: string | null;
  anchorLabel: string | null;
  quote: string | null;
  body: string;
  side: CommentSide;
  authorName: string;
  internal: boolean;
  /** The customer's comment that has not been sent to Econz yet. */
  draft: boolean;
  mine: boolean;
  status: 'OPEN' | 'RESOLVED';
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  replies: ReviewComment[];
}

/** What a new comment is about. */
export interface CommentAnchor { key: string | null; label: string; quote: string | null; }

export interface NewComment extends CommentAnchor { body: string; internal: boolean; }
export interface NewReply { threadId: string; body: string; internal: boolean; }
export interface EditComment { id: string; body: string; }
