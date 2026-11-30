import {
  Terminal,
  Database,
  BookOpen,
  Code2,
  Calculator,
  FlaskConical,
  Network,
  ClipboardList,
  Puzzle,
} from "lucide-react";
const icons = {
  terminal: Terminal,
  database: Database,
  "book-open": BookOpen,
  code: Code2,
  calculator: Calculator,
  flask: FlaskConical,
  network: Network,
  "clipboard-list": ClipboardList,
  puzzle: Puzzle,
};
export function ModuleIcon({
  name,
  className,
}: {
  name?: string;
  className?: string;
}) {
  const Icon =
    name && Object.hasOwn(icons, name)
      ? icons[name as keyof typeof icons]
      : Puzzle;
  return (
    <Icon
      className={className}
      aria-hidden="true"
      data-module-icon={name && Object.hasOwn(icons, name) ? name : "puzzle"}
    />
  );
}
