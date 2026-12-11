import { cn, focusRing } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import type { ComponentProps, ReactNode } from 'react';
import { createContext, useContext } from 'react';
import { Platform, View } from 'react-native';

export type SortDirection = 'asc' | 'desc' | false;

const NestedContext = createContext(false);

const cellAlign: Record<'left' | 'right', string> = {
  left: 'text-left',
  right: 'text-right',
};

const headJustify: Record<'left' | 'right', string> = {
  left: 'justify-start',
  right: 'justify-end',
};

/** Bordered surface frame wrapping a data table and its pagination footer. */
export function TableFrame({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <View
      className={cn(
        'min-w-0 overflow-hidden rounded-surface border border-line bg-surface',
        Platform.select({ web: 'shadow-raised' }),
        className,
      )}
    >
      {children}
    </View>
  );
}

/** Semantic web data table adapted from Clutch with optional compact `nested` density. */
export function Table({
  caption,
  nested = false,
  className,
  children,
}: {
  readonly caption: string;
  readonly nested?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <NestedContext.Provider value={nested}>
      <div className={cn('w-full min-w-0 overflow-x-auto', className)}>
        <table className="w-full border-collapse text-left font-sans text-caption text-fg">
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </div>
    </NestedContext.Provider>
  );
}

/** Table header band using Clutch's quiet `--table-head` surface and hairline rule. */
export function TableHeader({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <thead className={cn('border-b border-line bg-table-head text-fg-muted', className)}>
      {children}
    </thead>
  );
}

export function TableBody({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <tbody className={className}>{children}</tbody>;
}

export function TableRow({
  selected = false,
  className,
  children,
}: {
  readonly selected?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <tr
      className={cn(
        'border-b border-line transition-row duration-(--speed-fade-out) last:border-b-0',
        selected ? 'bg-selected' : 'hover:bg-hover',
        className,
      )}
    >
      {children}
    </tr>
  );
}

function sortIconName(direction: SortDirection) {
  if (direction === 'asc') {
    return 'arrow-up';
  }
  if (direction === 'desc') {
    return 'arrow-down';
  }
  return 'arrow-up-down';
}

function ariaSortOf(direction: SortDirection): 'ascending' | 'descending' | 'none' {
  if (direction === 'asc') {
    return 'ascending';
  }
  if (direction === 'desc') {
    return 'descending';
  }
  return 'none';
}

/**
 * Column header cell with optional interactive sorting (`aria-sort` and keyboard focus ring).
 */
export function TableHead({
  align = 'left',
  sortDirection,
  onSort,
  className,
  children,
}: {
  readonly align?: 'left' | 'right';
  readonly sortDirection?: SortDirection;
  readonly onSort?: () => void;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const nested = useContext(NestedContext);
  const sortable = Boolean(onSort);
  const ariaSort = sortable ? ariaSortOf(sortDirection ?? false) : undefined;
  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={cn(
        nested ? 'h-9 px-3' : 'h-10 px-4',
        'align-middle font-sans text-caption font-medium whitespace-nowrap text-fg-muted',
        cellAlign[align],
        className,
      )}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            'inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-control px-1 font-medium text-fg-muted select-none hover:text-fg pointer-coarse:min-h-11',
            headJustify[align],
            sortDirection && 'text-fg',
            focusRing,
          )}
        >
          <span>{children}</span>
          <Icon
            name={sortIconName(sortDirection ?? false)}
            className={sortDirection ? 'text-fg' : 'text-fg-subtle'}
          />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function TableCell({
  align = 'left',
  colSpan,
  className,
  children,
}: {
  readonly align?: 'left' | 'right';
  readonly colSpan?: number;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const nested = useContext(NestedContext);
  return (
    <td
      colSpan={colSpan}
      className={cn(
        nested ? 'px-3 py-2.5' : 'px-4 py-3',
        'align-top tabular-nums',
        cellAlign[align],
        className,
      )}
    >
      {children}
    </td>
  );
}

/**
 * Full-width recessed detail shelf inside a `TableBody` for nested org jobs tables.
 */
export function TableExpandedRow({
  colSpan,
  className,
  children,
}: {
  readonly colSpan: number;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <tr className={cn('border-b border-line bg-bg last:border-b-0', className)}>
      <td colSpan={colSpan} className="p-3 desktop:px-5 desktop:py-4">
        {children}
      </td>
    </tr>
  );
}

export function TableFooter({
  className,
  children,
  ...props
}: ComponentProps<typeof View> & {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <View
      className={cn(
        'flex-row flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-4 py-3',
        className,
      )}
      {...props}
    >
      {children}
    </View>
  );
}
