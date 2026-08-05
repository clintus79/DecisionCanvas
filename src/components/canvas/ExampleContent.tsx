import type { ExampleContentBlock } from "@/lib/supabase/types";

export const PLACEHOLDER_FILL =
  "bg-[repeating-linear-gradient(45deg,#eee,#eee_6px,#f5f5f5_6px,#f5f5f5_12px)] border border-line-soft rounded-md";

function EditableText({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`rounded border border-dashed border-dupe bg-white px-1 py-0.5 outline-none focus:border-solid ${className ?? ""}`}
    />
  );
}

export function ExampleContent({
  blocks,
  editMode,
  onChange,
}: {
  blocks: ExampleContentBlock[];
  editMode?: boolean;
  onChange?: (blocks: ExampleContentBlock[]) => void;
}) {
  function updateBlock(index: number, next: ExampleContentBlock) {
    if (!onChange) return;
    onChange(blocks.map((b, i) => (i === index ? next : b)));
  }

  return (
    <div className="flex flex-col gap-2">
      {blocks.map((block, i) => (
        <ExampleBlock
          key={i}
          block={block}
          editMode={editMode}
          onChange={(next) => updateBlock(i, next)}
        />
      ))}
    </div>
  );
}

function ExampleBlock({
  block,
  editMode,
  onChange,
}: {
  block: ExampleContentBlock;
  editMode?: boolean;
  onChange: (block: ExampleContentBlock) => void;
}) {
  switch (block.type) {
    case "text": {
      const sizeClass = {
        lg: "text-lg font-semibold",
        md: "text-sm text-muted-text",
        price: "text-base font-semibold",
        sm: "text-xs text-muted-text",
      }[block.variant];
      if (editMode) {
        return (
          <EditableText
            value={block.content}
            onChange={(content) => onChange({ ...block, content })}
            className={sizeClass}
          />
        );
      }
      return <div className={sizeClass}>{block.content}</div>;
    }
    case "line":
      return (
        <div
          className="h-2 rounded-sm bg-line-soft"
          style={{ width: block.width }}
        />
      );
    case "badge":
      if (editMode) {
        return (
          <EditableText
            value={block.content}
            onChange={(content) => onChange({ ...block, content })}
            className="text-[10px]"
          />
        );
      }
      return (
        <span className="mr-2 inline-block rounded border border-line px-2 py-1 text-[10px] text-muted-text">
          {block.content}
        </span>
      );
    case "cross-item":
      if (editMode) {
        return (
          <EditableText
            value={block.label}
            onChange={(label) => onChange({ ...block, label })}
            className="text-xs"
          />
        );
      }
      return (
        <span className="mr-4 inline-block text-xs text-[#5d5a88]">
          {block.label}{" "}
          <b className={block.included ? "text-above" : "text-cut"}>
            {block.included ? "✓" : "✕"}
          </b>
        </span>
      );
    case "checkbox-row":
      if (editMode) {
        return (
          <EditableText
            value={block.label}
            onChange={(label) => onChange({ ...block, label })}
            className="text-xs"
          />
        );
      }
      return (
        <div className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 flex-shrink-0 border-[1.5px] border-ink" />
          <span className="text-xs text-[#5d5a88]">{block.label}</span>
        </div>
      );
    case "ship-meta-row":
      if (editMode) {
        return (
          <div className="flex gap-2 py-1">
            <EditableText
              value={block.label}
              onChange={(label) => onChange({ ...block, label })}
              className="flex-1 text-xs"
            />
            <EditableText
              value={block.value}
              onChange={(value) => onChange({ ...block, value })}
              className="flex-1 text-xs"
            />
          </div>
        );
      }
      return (
        <div className="flex justify-between border-t border-line-soft py-1 text-xs">
          <span className="text-muted-text">{block.label}</span>
          <span className="text-ink">{block.value}</span>
        </div>
      );
    case "radio-row":
      if (editMode) {
        return (
          <EditableText
            value={block.label}
            onChange={(label) => onChange({ ...block, label })}
            className="text-xs"
          />
        );
      }
      return (
        <div className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 flex-shrink-0 rounded-full border-[1.5px] border-ink" />
          <span className="text-xs text-ink">{block.label}</span>
        </div>
      );
    case "editorial":
      return <div className={`h-20 ${PLACEHOLDER_FILL}`} />;
    default:
      return null;
  }
}
