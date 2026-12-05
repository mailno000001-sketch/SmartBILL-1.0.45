
import React from 'react';

export interface IconProps {
  size?: number;
  className?: string;
  spin?: boolean;
  ariaLabel?: string;
  [key: string]: unknown;
}

export const Icon = React.memo<IconProps & { name: string }>(({
  name,
  size,
  className,
  spin,
  ariaLabel,
  ...rest
}) => (
  <i
    {...rest}
    className={[
      'fa-solid',
      `fa-${name}`,
      className,
      spin ? 'fa-spin' : null,
    ]
      .filter(Boolean)
      .join(' ')}
    style={{ fontSize: size }}
    aria-hidden={ariaLabel ? undefined : 'true'}
    aria-label={ariaLabel}
    role={ariaLabel ? 'img' : undefined}
  />
));
Icon.displayName = 'Icon';

export const Icons: Record<string, React.FC<IconProps>> = {
  Upload: (p) => <Icon name="upload" {...p} />,
  FileText: (p) => <Icon name="file-invoice" {...p} />,
  Download: (p) => <Icon name="download" {...p} />,
  UploadFile: (p) => <Icon name="file-arrow-up" {...p} />,
  Plus: (p) => <Icon name="plus" {...p} />,
  Trash: (p) => <Icon name="trash" {...p} />,
  Settings: (p) => <Icon name="gear" {...p} />,
  Receipt: (p) => <Icon name="receipt" {...p} />,
  Dashboard: (p) => <Icon name="table-columns" {...p} />,
  ChevronRight: (p) => <Icon name="chevron-right" {...p} />,
  AlertCircle: (p) => <Icon name="circle-exclamation" {...p} />,
  Pen: (p) => <Icon name="pen" {...p} />,
  EllipsisVertical: (p) => <Icon name="ellipsis-vertical" {...p} />,
  CircleInfo: (p) => <Icon name="circle-info" {...p} />,
  RotateLeft: (p) => <Icon name="rotate-left" {...p} />,
  ArrowsRotate: (p) => <Icon name="arrows-rotate" {...p} />,
  Bell: (p) => <Icon name="bell" {...p} />,
  Desktop: (p) => <Icon name="desktop" {...p} />,
  Loader: (p) => <Icon name="spinner" spin {...p} />,
  Image: (p) => <Icon name="image" {...p} />,
  BookOpen: (p) => <Icon name="book-open" {...p} />,
  Bookmark: (p) => <Icon name="bookmark" {...p} />,
  Search: (p) => <Icon name="magnifying-glass" {...p} />,
  Building: (p) => <Icon name="building" {...p} />,
  FileCode: (p) => <Icon name="file-code" {...p} />,
  Sparkles: (p) => <Icon name="wand-magic-sparkles" {...p} />,
  Users: (p) => <Icon name="users" {...p} />,
  Import: (p) => <Icon name="file-import" {...p} />,
  Bars: (p) => <Icon name="bars" {...p} />,
  Times: (p) => <Icon name="xmark" {...p} />,
  Copy: (p) => <Icon name="copy" {...p} />,
  FilePdf: (p) => <Icon name="file-pdf" {...p} />,
  ArrowLeft: (p) => <Icon name="arrow-left" {...p} />,
  Tag: (p) => <Icon name="tag" {...p} />,
  ArrowUp: (p) => <Icon name="arrow-up" {...p} />,
  ArrowDown: (p) => <Icon name="arrow-down" {...p} />,
  Clone: (p) => <Icon name="copy" {...p} />,
  MoneyBill: (p) => <Icon name="money-bill-wave" {...p} />,
  FileCsv: (p) => <Icon name="file-csv" {...p} />,
  ListCheck: (p) => <Icon name="list-check" {...p} />,
  Database: (p) => <Icon name="database" {...p} />,
  Shield: (p) => <Icon name="shield-halved" {...p} />,
  Folder: (p) => <Icon name="folder" {...p} />,
  Pause: (p) => <Icon name="pause" {...p} />,
  Play: (p) => <Icon name="play" {...p} />,
  Stop: (p) => <Icon name="stop" {...p} />,
  Check: (p) => <Icon name="check" {...p} />,
  Circle: (p) => <Icon name="circle" {...p} />,
  CircleHalfStroke: (p) => <Icon name="circle-half-stroke" {...p} />,
  Clock: (p) => <Icon name="clock" {...p} />,
  LayoutDashboard: (p) => <Icon name="table-columns" {...p} />,
  Calculator: (p) => <Icon name="calculator" {...p} />,
  ChartBar: (p) => <Icon name="chart-column" {...p} />,
  Package: (p) => <Icon name="box" {...p} />,
  GripVertical: (p) => <Icon name="grip-vertical" {...p} />,
  Percent: (p) => <Icon name="percent" {...p} />,
  Truck: (p) => <Icon name="truck" {...p} />,
  Ship: (p) => <Icon name="ship" {...p} />,
  Qrcode: (p) => <Icon name="qrcode" {...p} />,
  ChevronDown: (p) => <Icon name="chevron-down" {...p} />,
  Bolt: (p) => <Icon name="bolt" {...p} />,
  Paperclip: (p) => <Icon name="paperclip" {...p} />,
  FileImage: (p) => <Icon name="file-image" {...p} />,
  File: (p) => <Icon name="file" {...p} />,
  TriangleExclamation: (p) => <Icon name="triangle-exclamation" {...p} />,
  CircleExclamation: (p) => <Icon name="circle-exclamation" {...p} />,
  ArrowRightArrowLeft: (p) => <Icon name="arrow-right-arrow-left" {...p} />,
  Equals: (p) => <Icon name="equals" {...p} />,
  HeartPulse: (p) => <Icon name="heart-pulse" {...p} />,
  Wrench: (p) => <Icon name="wrench" {...p} />,
  ScrewdriverWrench: (p) => <Icon name="screwdriver-wrench" {...p} />,
  Bug: (p) => <Icon name="bug" {...p} />,
  ClipboardCheck: (p) => <Icon name="clipboard-check" {...p} />,
  FileExport: (p) => <Icon name="file-export" {...p} />,
};
