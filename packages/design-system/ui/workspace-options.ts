import type { IconOptions } from '@repo/design-system/ui/options';

/** A route uses an href on web. An in-place view or a native destination sends a message. */
export type WorkspaceDestination<M> = {
  readonly label: string;
  readonly icon?: IconOptions['icon'];
  readonly active?: boolean;
  readonly href?: string;
  readonly onPress?: M;
};

export type WorkspaceSearch<M> = {
  readonly label: string;
  readonly query: string;
  readonly shortcut?: string;
  readonly open: boolean;
  readonly onUpdate: (text: string) => M;
  readonly onOpen: M;
  readonly onClose: M;
};

export type WorkspaceOptions<M, Content> = {
  readonly name: string;
  readonly navLabel?: string;
  readonly destinations: ReadonlyArray<WorkspaceDestination<M>>;
  readonly rail?: Content;
  /** A page change starts at the first row. Cancelling search returns to the prior page. */
  readonly page?: number;
  /** Increment to return to the first row even when already on the first page. */
  readonly focusFirst?: number;
  readonly footer?: Content;
  readonly search?: WorkspaceSearch<M> | undefined;
  readonly content: Content;
};

export type CollectionOptions<M, Content> = {
  readonly title: string;
  readonly back?: Content;
  readonly count?: number | undefined;
  readonly action?: Content;
  readonly search?: WorkspaceSearch<M> | undefined;
  readonly filters?: Content;
  readonly children: Content;
};

/** A row opens either a route or an in-place view. Its actions are independent. */
export type RowOptions<M, Content> = {
  readonly title: string;
  readonly icon?: IconOptions['icon'];
  readonly meta?: Content;
  readonly updated?: string;
  readonly actions?: Content;
} & (
  | { readonly href: string; readonly onOpen?: never }
  | {
      readonly href?: undefined;
      readonly onOpen: M;
    }
);

export type DetailOptions<M, Content> = {
  readonly title: string;
  readonly standalone?: boolean;
  readonly onClose: M;
  readonly closeLabel?: string;
  readonly actions?: Content;
  readonly children: Content;
  readonly aside?: Content;
  readonly menu?: Content;
  readonly dirty?: boolean;
  readonly dismissible?: boolean;
};
