import React from "react";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  Briefcase,
  Check,
  ChevronRight,
  Code2,
  Columns2,
  Copy,
  ExternalLink,
  EyeOff,
  FileSearch,
  FlaskConical,
  Folder,
  FolderPlus,
  Globe,
  GraduationCap,
  LayoutGrid,
  Minus,
  Moon,
  MoreVertical,
  Palette,
  PanelLeft,
  PanelRight,
  Pencil,
  Pin,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  ShieldCheck,
  SkipForward,
  Eraser,
  Square,
  Terminal,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
  Lock,
  LockOpen,
  History,
  Download,
  Home,
  type LucideProps,
} from "lucide-react";

export interface ChromeIconProps extends Omit<LucideProps, "ref"> {
  name: string;
  size?: number;
  className?: string;
}

const ICON_MAP: Record<string, React.ComponentType<LucideProps>> = {
  add: Plus,
  arrow_back: ArrowLeft,
  arrow_forward: ArrowRight,
  bedtime: Moon,
  bookmark: Bookmark,
  bookmarks: Bookmark,
  check: Check,
  chevron_right: ChevronRight,
  cleaning_services: Eraser,
  close: X,
  code: Code2,
  create_new_folder: FolderPlus,
  crop_square: Square,
  delete: Trash2,
  dock_to_left: PanelLeft,
  dock_to_right: PanelRight,
  download: Download,
  edit: Pencil,
  filter_none: Copy,
  find_in_page: FileSearch,
  folder: Folder,
  grid_view: LayoutGrid,
  history: History,
  home: Home,
  inventory_2: Archive,
  keep: Pin,
  left_panel_close: PanelLeft,
  left_panel_open: PanelRight,
  lock: Lock,
  lock_open: LockOpen,
  menu_book: BookOpen,
  minimize: Minus,
  more_vert: MoreVertical,
  open_in_new: ExternalLink,
  palette: Palette,
  person: User,
  play_pause: Play,
  print: Printer,
  public: Globe,
  push_pin: Pin,
  refresh: RefreshCw,
  remove: Minus,
  restore: RotateCcw,
  rocket_launch: Rocket,
  school: GraduationCap,
  science: FlaskConical,
  search: Search,
  shield_person: ShieldCheck,
  skip_next: SkipForward,
  splitscreen: Columns2,
  tab: Square,
  terminal: Terminal,
  vertical_split: Columns2,
  view_sidebar: PanelLeft,
  visibility_off: EyeOff,
  volume_off: VolumeX,
  volume_up: Volume2,
  work: Briefcase,
  zoom_in: ZoomIn,
  zoom_out: ZoomOut,
};

/**
 * Unified 1.5px-stroke chrome icon powered by lucide-react.
 * Inherits currentColor so it adapts seamlessly across Dark & Light --c-* tokens.
 * Note: keep Material Symbols `settings` separate per project invariants.
 */
export const ChromeIcon: React.FC<ChromeIconProps> = ({
  name,
  size = 16,
  strokeWidth = 1.5,
  className = "",
  ...rest
}) => {
  const Icon = ICON_MAP[name];
  if (!Icon) {
    return (
      <span
        className={`material-symbols-outlined ${className}`}
        style={{ fontSize: size }}
        aria-hidden="true"
      >
        {name}
      </span>
    );
  }
  return (
    <Icon
      size={size}
      strokeWidth={strokeWidth}
      className={`shrink-0 ${className}`}
      aria-hidden="true"
      {...rest}
    />
  );
};

export default ChromeIcon;
