export function normalizeResume(s: string) {
  return s
    .normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u00ad\u200b\ufeff]/g, "")
    .replace(/[\uE000-\uF8FF]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
export const isLatex = (s: string) =>
  /\\(?:documentclass|begin\s*\{document|section\*?\s*\{|resume(?:Item|Subheading)|cventry)/i.test(
    s,
  );
// Read visible labels and arguments without executing TeX or opening referenced files.
export function latexText(source: string) {
  const warnings = new Set<string>();
  const start = source.match(/\\begin\s*\{document\}/);
  const prefix = start ? source.slice(0, start.index) : "";
  const constants = new Map<string, string>();
  for (const m of prefix.matchAll(
    /\\(?:newcommand|renewcommand)\*?\s*\{\\([a-zA-Z]+)\}\s*\{([^{}\\#\n]+)\}/g,
  ))
    constants.set(m[1], m[2]);
  const text = (start ? source.slice(start.index! + start[0].length) : source)
    .split(/\\end\s*\{document\}/)[0]
    .replace(/\r/g, "");
  let i = 0;
  const space = () => {
    while (/[ \t]/.test(text[i] || "")) i++;
  };
  function group(open: string, close: string, level: number): string {
    space();
    if (text[i] !== open) return "";
    i++;
    return read(close, level + 1);
  }
  function read(end: string, level: number): string {
    if (level > 45)
      throw Error("Too many nested groups. Upload the compiled PDF instead.");
    let out = "";
    const arg = () => group("{", "}", level);
    const opt = () => group("[", "]", level);
    while (i < text.length) {
      const c = text[i++];
      if (c === end) return out;
      if (c === "%") {
        while (i < text.length && text[i] !== "\n") i++;
        continue;
      }
      if (c === "{") {
        out += read("}", level + 1);
        continue;
      }
      if (c !== "\\") {
        out += c === "~" || c === "&" ? " " : c === "$" || c === "}" ? "" : c;
        continue;
      }
      const from = i;
      while (/[a-zA-Z@]/.test(text[i] || "")) i++;
      if (i === from) {
        const sym = text[i++] || "";
        if (sym === "\\") {
          out += "\n";
          opt();
        } else if ("&#%_{}$".includes(sym)) out += sym;
        else if ("'`^~\"".includes(sym)) {
          const v = arg() || text[i++] || "";
          out +=
            v +
            (
              {
                "'": "\u0301",
                "`": "\u0300",
                "^": "\u0302",
                "~": "\u0303",
                '"': "\u0308",
              } as Record<string, string>
            )[sym];
        } else out += " ";
        continue;
      }
      const cmd = text.slice(from, i);
      if (text[i] === "*") i++;
      space();
      if (text[i] === "[") opt();
      if (cmd === "begin" || cmd === "end") {
        const env = arg();
        if (cmd === "begin") {
          if (
            /^(tabular|tabular\*|tabularx|longtable|minipage|multicols|array)$/.test(
              env,
            )
          )
            arg();
          if (/^(tabular\*|tabularx)$/.test(env)) arg();
          if (text[i] === "[") opt();
        }
        out += "\n";
        continue;
      }
      if (/^(input|include|subfile)$/.test(cmd)) {
        arg();
        warnings.add(
          "External TeX files were not loaded. Use the compiled PDF for all sections.",
        );
        continue;
      }
      if (
        /^(newcommand|renewcommand|providecommand|newenvironment|def)$/.test(
          cmd,
        )
      ) {
        arg();
        opt();
        arg();
        if (cmd === "newenvironment") arg();
        continue;
      }
      if (
        /^(documentclass|usepackage|vspace|hspace|color|label|includegraphics|url|write|special|pagestyle|setlength|addtolength|fontsize|faIcon|rule|phantom)$/.test(
          cmd,
        )
      ) {
        arg();
        if (/^(setlength|addtolength|fontsize|rule)$/.test(cmd)) arg();
        continue;
      }
      if (/^(href|textcolor|colorbox|texorpdfstring)$/.test(cmd)) {
        const first = arg(),
          second = arg();
        out += cmd === "texorpdfstring" ? first : second;
        continue;
      }
      if (
        /^(section|subsection|cvsection|subsubsection|chapter|paragraph)$/i.test(
          cmd,
        )
      ) {
        out += "\n" + arg() + "\n";
        continue;
      }
      if (
        /^(item|resumeItem|resumeSubItem|cvitem|cvachievement|achievement|skill)$/i.test(
          cmd,
        )
      ) {
        out += "\n• ";
        continue;
      }
      if (
        /^(resumeSubheading|resumeProjectHeading|resumeSubSubheading|cventry|cvevent|project|education|experience|entry)$/i.test(
          cmd,
        )
      ) {
        const parts: string[] = [];
        while (text[i] === "{" && parts.length < 8) {
          const val = arg().trim();
          if (val) parts.push(val);
          space();
        }
        out += "\n" + parts.join(" | ") + "\n";
        continue;
      }
      if (
        /^(par|newline|linebreak|smallskip|medskip|bigskip|newpage|.*ListStart|.*ListEnd)$/.test(
          cmd,
        )
      )
        out += "\n";
      else if (cmd === "textbullet" || cmd === "bullet") out += "• ";
      else if (cmd === "LaTeX" || cmd === "TeX") out += cmd;
      else if (cmd === "textbar") out += " | ";
      else if (cmd === "textasciitilde") out += "~";
      else if (cmd === "textendash") out += "–";
      else if (cmd === "textemdash") out += "—";
      else if (constants.has(cmd)) out += constants.get(cmd);
      else if (text[i] === "{") {
        out += arg();
        while (text[i] === "{") out += " " + arg();
      } else out += " ";
    }
    if (end) warnings.add("Check unmatched braces in the TeX source.");
    return out;
  }
  const body = normalizeResume(
    read("", 0).replace(/---/g, "—").replace(/--/g, "–"),
  );
  return { body, warning: Array.from(warnings).join(" ") };
}
export function sectionName(line: string) {
  const title = line.replace(/:$/, "").trim();
  return /^(education|(?:technical |core |professional )?skills(?: & certifications)?|(?:professional |work |relevant |internship )?experience|(?:personal |selected |academic |key )?projects|achievements|awards|certifications|publications|summary|profile|leadership|volunteering|positions of responsibility|languages|interests|coursework|training|internships|extracurricular activities)$/i.test(
    title,
  )
    ? title
    : "";
}
