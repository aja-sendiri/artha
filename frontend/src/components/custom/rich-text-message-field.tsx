import { useEffect, useId, useRef } from 'react';
import { CharacterCount } from '@tiptap/extension-character-count';
import { Link } from '@tiptap/extension-link';
import { Placeholder } from '@tiptap/extension-placeholder';
import { StarterKit } from '@tiptap/starter-kit';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import {
  BoldIcon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  UnderlineIcon,
} from 'lucide-react';
import { FieldLabel } from '@/components/custom/field-label';
import { RichTextLinkControl } from '@/components/custom/rich-text-link-control';
import { plainTextToRichHtml } from '@/components/custom/rich-text-utils';
import { cn } from '@/lib/utils';

export interface RichTextValue {
  readonly text: string;
  readonly html: string;
}

export interface RichTextMessageFieldProps {
  readonly id?: string;
  readonly label: string;
  readonly valueHtml: string;
  readonly valueText: string;
  readonly onChange: (next: RichTextValue) => void;
  readonly placeholder?: string;
  readonly maxLength?: number;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly describedBy?: string | undefined;
  readonly className?: string;
}

interface ToolbarButtonProps {
  readonly label: string;
  readonly active: boolean;
  readonly disabled: boolean;
  readonly onClick: () => void;
  readonly children: React.ReactNode;
}

function ToolbarButton({ label, active, disabled, onClick, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors sm:size-7',
        'hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        'disabled:cursor-not-allowed disabled:opacity-50',
        active && 'bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary',
      )}
    >
      {children}
    </button>
  );
}

function RichTextToolbar({
  editor,
  disabled,
}: {
  readonly editor: Editor;
  readonly disabled: boolean;
}) {
  const activeState = useEditorState({
    editor,
    selector: (ctx) => ({
      bold: ctx.editor.isActive('bold'),
      italic: ctx.editor.isActive('italic'),
      underline: ctx.editor.isActive('underline'),
      link: ctx.editor.isActive('link'),
      bulletList: ctx.editor.isActive('bulletList'),
      orderedList: ctx.editor.isActive('orderedList'),
    }),
  });

  return (
    <div
      role="toolbar"
      aria-label="Pemformatan pesan"
      className="flex flex-wrap items-center gap-0.5 border-b border-input bg-muted/30 px-1.5 py-1"
    >
      <ToolbarButton
        label="Tebal"
        active={activeState.bold}
        disabled={disabled}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <BoldIcon className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Miring"
        active={activeState.italic}
        disabled={disabled}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <ItalicIcon className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Garis bawah"
        active={activeState.underline}
        disabled={disabled}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <UnderlineIcon className="size-4" />
      </ToolbarButton>
      <RichTextLinkControl editor={editor} active={activeState.link} disabled={disabled} />
      <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
      <ToolbarButton
        label="Daftar poin"
        active={activeState.bulletList}
        disabled={disabled}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <ListIcon className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Daftar bernomor"
        active={activeState.orderedList}
        disabled={disabled}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrderedIcon className="size-4" />
      </ToolbarButton>
    </div>
  );
}

export function RichTextMessageField({
  id,
  label,
  valueHtml,
  valueText,
  onChange,
  placeholder = 'Tulis isi pesan...',
  maxLength = 10_000,
  required = false,
  disabled = false,
  invalid = false,
  describedBy,
  className,
}: RichTextMessageFieldProps) {
  const fallbackId = useId();
  const fieldId = id ?? fallbackId;
  const labelId = `${fieldId}-label`;
  const countId = `${fieldId}-count`;
  const ariaDescribedBy = describedBy !== undefined && describedBy !== ''
    ? `${describedBy} ${countId}`
    : countId;
  const initialContent = valueHtml !== '' ? valueHtml : plainTextToRichHtml(valueText);
  const lastEmittedHtmlRef = useRef(initialContent);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        blockquote: false,
        code: false,
        codeBlock: false,
        heading: false,
        horizontalRule: false,
        link: false,
        strike: false,
        trailingNode: false,
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        protocols: ['http', 'https', 'mailto'],
        HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
      }),
      Placeholder.configure({ placeholder }),
      CharacterCount.configure({ limit: maxLength }),
    ],
    content: initialContent,
    editable: !disabled,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        id: fieldId,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': labelId,
        'aria-describedby': ariaDescribedBy,
        'aria-invalid': invalid ? 'true' : 'false',
        'aria-required': String(required),
      },
    },
    onUpdate: ({ editor: current }) => {
      const text = current.getText({ blockSeparator: '\n' }).trim();
      const html = text === '' ? '' : current.getHTML();
      lastEmittedHtmlRef.current = html;
      onChangeRef.current({ text, html });
    },
  });

  useEffect(() => {
    if (editor === null || editor.isDestroyed) {
      return;
    }
    const nextAttributes: Record<string, string> = {
      id: fieldId,
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-labelledby': labelId,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': invalid ? 'true' : 'false',
      'aria-required': String(required),
    };
    editor.setOptions({ editorProps: { attributes: nextAttributes } });
  }, [ariaDescribedBy, editor, fieldId, invalid, labelId, required]);

  useEffect(() => {
    if (editor !== null && !editor.isDestroyed) {
      editor.setEditable(!disabled);
    }
  }, [disabled, editor]);

  useEffect(() => {
    if (editor === null || editor.isDestroyed) {
      return;
    }
    const desired = valueHtml !== '' ? valueHtml : plainTextToRichHtml(valueText);
    if (desired === lastEmittedHtmlRef.current) {
      return;
    }
    lastEmittedHtmlRef.current = desired;
    editor.commands.setContent(desired, { emitUpdate: false });
  }, [editor, valueHtml, valueText]);

  const rawCharCount = useEditorState({
    editor,
    selector: (ctx) => ctx.editor?.storage.characterCount.characters() ?? valueText.length,
  });
  const charCount = rawCharCount ?? valueText.length;

  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <FieldLabel
        id={labelId}
        htmlFor={fieldId}
        required={required}
        onClick={() => editor?.commands.focus()}
      >
        {label}
      </FieldLabel>
      <div
        className={cn(
          'artha-rte overflow-hidden rounded-lg border border-input bg-transparent shadow-xs transition-[color,box-shadow] dark:bg-input/30',
          'focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50',
          invalid && 'border-destructive focus-within:border-destructive focus-within:ring-destructive/20',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      >
        {editor !== null && <RichTextToolbar editor={editor} disabled={disabled} />}
        <div className="max-h-64 min-h-0 overflow-y-auto px-3 py-2">
          <EditorContent editor={editor} />
        </div>
      </div>
      <div className="flex justify-end">
        <span
          id={countId}
          className={cn(
            'text-xs tabular-nums text-muted-foreground',
            charCount >= maxLength && 'font-medium text-destructive',
          )}
        >
          {charCount}/{maxLength}
        </span>
      </div>
    </div>
  );
}
