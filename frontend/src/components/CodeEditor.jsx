import React, { useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { Check, Copy, Play, RotateCcw } from 'lucide-react';

export const EDITOR_LANGUAGES = [
  { id: 'python', label: 'Python 3', shortLabel: 'Python', filename: 'solution.py', ext: 'PY' },
  { id: 'c', label: 'C (C11)', shortLabel: 'C', filename: 'solution.c', ext: 'C' },
  { id: 'cpp', label: 'C++ (C++17)', shortLabel: 'C++', filename: 'solution.cpp', ext: 'C++' },
  { id: 'java', label: 'Java 17', shortLabel: 'Java', filename: 'Solution.java', ext: 'JAVA' },
];

const LANG_MAP = Object.fromEntries(EDITOR_LANGUAGES.map((l) => [l.id, l]));

/**
 * Custom Ocean-Slate editor frame harmonized with Recruitment Copilot
 * (Ocean Blue #176B87, Cloud Gray #EAF1F4, Papaya #FFAB80) paired with
 * VS Code Dark+ syntax readability inside the editing surface.
 */
const oceanSlateTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#142028',
      color: '#D8E3E8',
      fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fontSize: '13px',
      lineHeight: '1.55',
    },
    '.cm-content': {
      caretColor: '#FFAB80',
      padding: '10px 0',
      fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#FFAB80',
      borderLeftWidth: '2px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: '#244F67',
    },
    '.cm-selectionMatch': {
      backgroundColor: '#1F4255',
    },
    '.cm-activeLine': {
      backgroundColor: '#1C2F3B',
    },
    '.cm-gutters': {
      backgroundColor: '#101A21',
      color: '#607B89',
      borderRight: '1px solid #253742',
      userSelect: 'none',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 10px 0 12px',
      minWidth: '40px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#1C2F3B',
      color: '#EAF1F4',
    },
    '.cm-foldGutter .cm-gutterElement': {
      padding: '0 4px',
      color: '#5C7785',
    },
    '.cm-foldGutter .cm-gutterElement:hover': {
      color: '#EAF1F4',
    },
    '.cm-matchingBracket, .cm-nonmatchingBracket': {
      backgroundColor: 'rgba(23, 107, 135, 0.38)',
      outline: '1px solid #2C829C',
      borderRadius: '2px',
    },
    '.cm-searchMatch': {
      backgroundColor: 'rgba(255, 171, 128, 0.25)',
      outline: '1px solid rgba(255, 171, 128, 0.55)',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'rgba(255, 171, 128, 0.45)',
    },
    '.cm-panels': {
      backgroundColor: '#0E181E',
      color: '#D8E3E8',
      borderColor: '#253742',
    },
    '.cm-panels.cm-panels-top': {
      borderBottom: '1px solid #253742',
    },
    '.cm-textfield': {
      backgroundColor: '#142028',
      color: '#EAF1F4',
      border: '1px solid #2E4552',
      borderRadius: '4px',
    },
    '.cm-button': {
      backgroundImage: 'none',
      backgroundColor: '#176B87',
      color: '#FFFFFF',
      border: '1px solid #2C829C',
      borderRadius: '4px',
    },
    '.cm-tooltip': {
      backgroundColor: '#0E181E',
      border: '1px solid #253742',
      color: '#D8E3E8',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: '#176B87',
      color: '#FFFFFF',
    },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    },
  },
  { dark: true }
);

/** VS Code Dark+ syntax highlighting palette via Lezer tags. */
const vsCodeDarkPlusHighlight = HighlightStyle.define([
  { tag: [tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword], color: '#C586C0' },
  {
    tag: [
      tags.keyword,
      tags.definitionKeyword,
      tags.modifier,
      tags.bool,
      tags.null,
      tags.self,
      tags.atom,
      tags.unit,
    ],
    color: '#569CD6',
  },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.macroName], color: '#4EC9B0' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.standard(tags.name)], color: '#DCDCAA' },
  { tag: [tags.variableName, tags.propertyName, tags.attributeName, tags.labelName], color: '#9CDCFE' },
  { tag: [tags.definition(tags.variableName), tags.definition(tags.propertyName)], color: '#9CDCFE' },
  { tag: [tags.string, tags.special(tags.string), tags.character, tags.regexp], color: '#CE9178' },
  { tag: [tags.number, tags.integer, tags.float], color: '#B5CEA8' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: '#6A9955', fontStyle: 'italic' },
  { tag: [tags.meta, tags.processingInstruction], color: '#C586C0' },
  { tag: [tags.operator, tags.punctuation, tags.separator, tags.bracket], color: '#D4D4D4' },
  { tag: [tags.invalid], color: '#F48771', textDecoration: 'underline' },
]);

function getLanguageExtension(lang) {
  switch (lang) {
    case 'c':
    case 'cpp':
      return cpp();
    case 'java':
      return java();
    case 'python':
    default:
      return python();
  }
}

/**
 * VS Code-styled multi-language CodeMirror 6 editor with:
 * - Parser-accurate syntax coloring (Python, C, C++, Java)
 * - Smart auto-indentation (Python `:` / C-family `{}`), bracket matching, auto-close, folding
 * - Ctrl/Cmd+F search, Tab/Shift+Tab indent/dedent, Ctrl/Cmd+Enter run shortcut
 * - File-tab language switcher, Copy, Reset, and live Ln/Col status bar
 */
export default function CodeEditor({
  value = '',
  onChange,
  language = 'python',
  onLanguageChange = null,
  allowedLanguages = ['python', 'c', 'cpp', 'java'],
  showLanguageTabs = true,
  onReset = null,
  onRun = null,
  height = '320px',
  readOnly = false,
  placeholder = '',
}) {
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [copied, setCopied] = useState(false);

  const visibleLanguages = useMemo(
    () => EDITOR_LANGUAGES.filter((l) => allowedLanguages.includes(l.id)),
    [allowedLanguages]
  );
  const currentMeta = LANG_MAP[language] || EDITOR_LANGUAGES[0];

  const extensions = useMemo(() => {
    const exts = [
      oceanSlateTheme,
      syntaxHighlighting(vsCodeDarkPlusHighlight),
      getLanguageExtension(language),
      indentUnit.of('    '),
      EditorState.tabSize.of(4),
      keymap.of([indentWithTab]),
      EditorView.lineWrapping,
    ];
    if (onRun && !readOnly) {
      exts.push(
        Prec.highest(
          keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                onRun();
                return true;
              },
            },
          ])
        )
      );
    }
    return exts;
  }, [language, onRun, readOnly]);

  function handleCopy() {
    if (!navigator?.clipboard) return;
    navigator.clipboard
      .writeText(value || '')
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => {});
  }

  function handleUpdate(viewUpdate) {
    if (viewUpdate.selectionSet || viewUpdate.docChanged) {
      const head = viewUpdate.state.selection.main.head;
      const lineObj = viewUpdate.state.doc.lineAt(head);
      setCursor({ line: lineObj.number, col: head - lineObj.from + 1 });
    }
  }

  return (
    <div className="rounded-[10px] overflow-hidden border border-[#253742] bg-[#142028] shadow-sm">
      {/* Top IDE File-Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0E181E] border-b border-[#253742] px-2 min-h-[38px]">
        <div className="flex items-center overflow-x-auto">
          {showLanguageTabs && onLanguageChange ? (
            visibleLanguages.map((lang) => {
              const active = lang.id === language;
              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => onLanguageChange(lang.id)}
                  className={`relative px-3 h-[38px] text-[12px] font-mono inline-flex items-center gap-1.5 border-r border-[#253742] transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#142028] text-[#EAF1F4] font-medium'
                      : 'bg-[#0E181E] text-[#7F98A6] hover:text-[#EAF1F4] hover:bg-[#142028]/60'
                  }`}
                >
                  {active && (
                    <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FFAB80]" aria-hidden="true" />
                  )}
                  <span
                    className={`text-[9px] font-sans font-semibold px-1 py-0.5 rounded-[3px] tracking-wide ${
                      active
                        ? 'bg-[#176B87]/40 text-[#9CDCFE]'
                        : 'bg-[#1C2F3B] text-[#7F98A6]'
                    }`}
                  >
                    {lang.ext}
                  </span>
                  <span>{lang.filename}</span>
                </button>
              );
            })
          ) : (
            <div className="px-2.5 h-[38px] text-[12px] font-mono inline-flex items-center gap-1.5 text-[#EAF1F4]">
              <span className="text-[9px] font-sans font-semibold px-1 py-0.5 rounded-[3px] bg-[#176B87]/40 text-[#9CDCFE]">
                {currentMeta.ext}
              </span>
              <span>{currentMeta.filename}</span>
            </div>
          )}
        </div>

        {/* Right Toolbar Actions */}
        <div className="flex items-center gap-1 pr-1 py-1">
          <button
            type="button"
            onClick={handleCopy}
            className="h-7 px-2 rounded-[5px] text-[11px] text-[#9BB2BE] hover:text-[#EAF1F4] hover:bg-[#1C2F3B] inline-flex items-center gap-1 transition-colors"
            title="Copy code"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#4EC9B0]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          {onReset && !readOnly && (
            <button
              type="button"
              onClick={onReset}
              className="h-7 px-2 rounded-[5px] text-[11px] text-[#9BB2BE] hover:text-[#EAF1F4] hover:bg-[#1C2F3B] inline-flex items-center gap-1 transition-colors"
              title="Reset starter template"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}

          {onRun && !readOnly && (
            <button
              type="button"
              onClick={onRun}
              className="h-7 px-2.5 rounded-[5px] text-[11px] font-medium bg-[#176B87] hover:bg-[#1E7E9E] text-white inline-flex items-center gap-1 transition-colors ml-0.5"
              title="Run sample tests (Ctrl+Enter)"
            >
              <Play className="w-3 h-3" />
              <span>Run</span>
            </button>
          )}
        </div>
      </div>

      {/* CodeMirror 6 Editing Canvas */}
      <CodeMirror
        value={value}
        height={height}
        theme="none"
        readOnly={readOnly}
        editable={!readOnly}
        placeholder={placeholder}
        extensions={extensions}
        onChange={(val) => {
          if (onChange) onChange(val);
        }}
        onUpdate={handleUpdate}
        basicSetup={{
          lineNumbers: true,
          highlightActiveLineGutter: true,
          highlightSpecialChars: true,
          history: true,
          foldGutter: true,
          drawSelection: true,
          dropCursor: true,
          allowMultipleSelections: true,
          indentOnInput: true,
          syntaxHighlighting: false,
          bracketMatching: true,
          closeBrackets: true,
          autocompletion: true,
          rectangularSelection: true,
          crosshairCursor: false,
          highlightActiveLine: true,
          highlightSelectionMatches: true,
          closeBracketsKeymap: true,
          defaultKeymap: true,
          searchKeymap: true,
          historyKeymap: true,
          foldKeymap: true,
          completionKeymap: true,
          tabSize: 4,
        }}
      />

      {/* Bottom IDE Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 h-[26px] bg-[#0E181E] border-t border-[#253742] text-[11px] text-[#7F98A6] font-mono">
        <div className="flex items-center gap-3">
          <span className="text-[#9CDCFE]">{currentMeta.label}</span>
          <span>Ln {cursor.line}, Col {cursor.col}</span>
          <span>Spaces: 4</span>
          <span className="hidden sm:inline">UTF-8</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden md:inline">Ctrl+F Find</span>
          {onRun && !readOnly && (
            <span className="text-[#FFAB80]">Ctrl+Enter Run</span>
          )}
        </div>
      </div>
    </div>
  );
}
