export interface SyntaxColors {
  comment: string;
  keyword: string;
  string: string;
  number: string;
  bool: string;
  function: string;
  type: string;
  class: string;
  variable: string;
  parameter: string;
  property: string;
  operator: string;
  punctuation: string;
  tag: string;
  attribute: string;
  heading: string;
  link: string;
  url: string;
  invalid: string;
  meta: string;
  constant: string;
  regexp: string;
  escape: string;
  inserted: string;
  deleted: string;
  changed: string;
}

export interface ThemeDefinition {
  id: string;
  name: string;
  type: 'dark' | 'light';
  bg: string;
  panel: string;
  panel2: string;
  border: string;
  line: string;
  text: string;
  strong: string;
  muted: string;
  accent: string;
  accentFg: string;
  accentSoft: string;
  activeLine: string;
  shadow: string;
  selection: string;
  selectionMatch: string;
  selectionMatchSelected: string;
  gutterFg: string;
  dirty: string;
  cursor: string;
  bracketPairs: [string, string, string];
  syntax: SyntaxColors;
  custom?: boolean;
}

const s = (
  comment: string, keyword: string, string: string, number: string, fn: string, type: string,
  tag: string, attr: string, operator: string, heading: string, prop: string, constant: string,
  bool = number, punct = '', inserted = '#3fb950', deleted = '#f85149', changed = '#e2b340',
): SyntaxColors => ({
  comment, keyword, string, number, bool, function: fn, type, class: type, variable: '',
  parameter: '', property: prop, operator, punctuation: punct, tag, attribute: attr, heading,
  link: fn, url: fn, invalid: '#ff5370', meta: comment, constant, regexp: string, escape: number,
  inserted, deleted, changed,
});

export const BUILTIN_THEMES: ThemeDefinition[] = [
  {
    id: 'one-dark', name: 'One Dark', type: 'dark', bg: '#282c34', panel: '#21252b', panel2: '#2c313a',
    border: '#181a1f', line: '#333842', text: '#abb2bf', strong: '#e6e9ef', muted: '#7f8694',
    accent: '#61afef', accentFg: '#0d1117', accentSoft: 'rgba(97,175,239,.15)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.45)', selection: 'rgba(97,175,239,.28)', selectionMatch: 'rgba(229,192,123,.20)',
    selectionMatchSelected: 'rgba(229,192,123,.48)', gutterFg: '#636b78', dirty: '#e5c07b', cursor: '#528bff',
    bracketPairs: ['#e5c07b', '#c678dd', '#56b6c2'],
    syntax: s('#68707d', '#c678dd', '#98c379', '#d19a66', '#61afef', '#e5c07b', '#e06c75', '#d19a66', '#56b6c2', '#e06c75', '#e06c75', '#d19a66', '#d19a66', '#abb2bf', '#98c379', '#e06c75', '#e5c07b'),
  },
  {
    id: 'one-light', name: 'One Light', type: 'light', bg: '#fafafa', panel: '#f0f0f0', panel2: '#e5e5e6',
    border: '#d0d0d0', line: '#e2e2e2', text: '#383a42', strong: '#1b1d22', muted: '#8a8d95',
    accent: '#4078f2', accentFg: '#ffffff', accentSoft: 'rgba(64,120,242,.12)', activeLine: 'rgba(0,0,0,.035)',
    shadow: 'rgba(0,0,0,.14)', selection: 'rgba(64,120,242,.20)', selectionMatch: 'rgba(193,132,0,.18)',
    selectionMatchSelected: 'rgba(193,132,0,.42)', gutterFg: '#9da5b4', dirty: '#c18401', cursor: '#526fff',
    bracketPairs: ['#c18401', '#a626a4', '#0184bc'],
    syntax: s('#a0a1a7', '#a626a4', '#50a14f', '#986801', '#4078f2', '#c18401', '#e45649', '#986801', '#0184bc', '#e45649', '#e45649', '#986801', '#986801', '#383a42', '#50a14f', '#e45649', '#c18401'),
  },
  {
    id: 'dracula', name: 'Dracula', type: 'dark', bg: '#282a36', panel: '#21222c', panel2: '#343746',
    border: '#191a21', line: '#3a3d4d', text: '#f8f8f2', strong: '#ffffff', muted: '#8792c4',
    accent: '#bd93f9', accentFg: '#16171f', accentSoft: 'rgba(189,147,249,.16)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(189,147,249,.28)', selectionMatch: 'rgba(255,184,108,.20)',
    selectionMatchSelected: 'rgba(255,184,108,.45)', gutterFg: '#6272a4', dirty: '#ffb86c', cursor: '#f8f8f2',
    bracketPairs: ['#f1fa8c', '#ff79c6', '#8be9fd'],
    syntax: s('#6272a4', '#ff79c6', '#f1fa8c', '#bd93f9', '#50fa7b', '#8be9fd', '#ff79c6', '#50fa7b', '#ff79c6', '#bd93f9', '#ffb86c', '#bd93f9', '#bd93f9', '#f8f8f2', '#50fa7b', '#ff5555', '#ffb86c'),
  },
  {
    id: 'nord', name: 'Nord', type: 'dark', bg: '#2e3440', panel: '#272c36', panel2: '#3b4252',
    border: '#1f242d', line: '#3b4252', text: '#d8dee9', strong: '#eceff4', muted: '#8391ab',
    accent: '#88c0d0', accentFg: '#1b222c', accentSoft: 'rgba(136,192,208,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.45)', selection: 'rgba(136,192,208,.26)', selectionMatch: 'rgba(235,203,139,.20)',
    selectionMatchSelected: 'rgba(235,203,139,.45)', gutterFg: '#616e88', dirty: '#ebcb8b', cursor: '#d8dee9',
    bracketPairs: ['#ebcb8b', '#b48ead', '#88c0d0'],
    syntax: s('#6c7a93', '#81a1c1', '#a3be8c', '#b48ead', '#88c0d0', '#8fbcbb', '#81a1c1', '#8fbcbb', '#81a1c1', '#88c0d0', '#d8dee9', '#81a1c1', '#81a1c1', '#eceff4', '#a3be8c', '#bf616a', '#ebcb8b'),
  },
  {
    id: 'tokyo-night', name: 'Tokyo Night', type: 'dark', bg: '#1a1b26', panel: '#16161e', panel2: '#24283b',
    border: '#101014', line: '#2a2e42', text: '#c0caf5', strong: '#e0e6ff', muted: '#737aa2',
    accent: '#7aa2f7', accentFg: '#0d1020', accentSoft: 'rgba(122,162,247,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(122,162,247,.28)', selectionMatch: 'rgba(224,175,104,.20)',
    selectionMatchSelected: 'rgba(224,175,104,.45)', gutterFg: '#565f89', dirty: '#e0af68', cursor: '#c0caf5',
    bracketPairs: ['#e0af68', '#bb9af7', '#7dcfff'],
    syntax: s('#565f89', '#bb9af7', '#9ece6a', '#ff9e64', '#7aa2f7', '#2ac3de', '#f7768e', '#bb9af7', '#89ddff', '#7aa2f7', '#73daca', '#ff9e64', '#ff9e64', '#c0caf5', '#9ece6a', '#f7768e', '#e0af68'),
  },
  {
    id: 'tokyo-night-storm', name: 'Tokyo Night Storm', type: 'dark', bg: '#24283b', panel: '#1f2335', panel2: '#292e42',
    border: '#16161e', line: '#2f334d', text: '#c0caf5', strong: '#e0e6ff', muted: '#7982a9',
    accent: '#7aa2f7', accentFg: '#0d1020', accentSoft: 'rgba(122,162,247,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(122,162,247,.28)', selectionMatch: 'rgba(224,175,104,.20)',
    selectionMatchSelected: 'rgba(224,175,104,.45)', gutterFg: '#5a638a', dirty: '#e0af68', cursor: '#c0caf5',
    bracketPairs: ['#e0af68', '#bb9af7', '#7dcfff'],
    syntax: s('#565f89', '#bb9af7', '#9ece6a', '#ff9e64', '#7aa2f7', '#2ac3de', '#f7768e', '#bb9af7', '#89ddff', '#7aa2f7', '#73daca', '#ff9e64', '#ff9e64', '#c0caf5', '#9ece6a', '#f7768e', '#e0af68'),
  },
  {
    id: 'catppuccin-mocha', name: 'Catppuccin Mocha', type: 'dark', bg: '#1e1e2e', panel: '#181825', panel2: '#313244',
    border: '#11111b', line: '#313244', text: '#cdd6f4', strong: '#f5f6fa', muted: '#7f849c',
    accent: '#cba6f7', accentFg: '#11111b', accentSoft: 'rgba(203,166,247,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(203,166,247,.26)', selectionMatch: 'rgba(249,226,175,.20)',
    selectionMatchSelected: 'rgba(249,226,175,.45)', gutterFg: '#6c7086', dirty: '#f9e2af', cursor: '#f5e0dc',
    bracketPairs: ['#f9e2af', '#cba6f7', '#89dceb'],
    syntax: s('#6c7086', '#cba6f7', '#a6e3a1', '#fab387', '#89b4fa', '#f9e2af', '#f38ba8', '#f9e2af', '#89dceb', '#89b4fa', '#94e2d5', '#fab387', '#fab387', '#cdd6f4', '#a6e3a1', '#f38ba8', '#f9e2af'),
  },
  {
    id: 'catppuccin-macchiato', name: 'Catppuccin Macchiato', type: 'dark', bg: '#24273a', panel: '#1e2030', panel2: '#363a4f',
    border: '#181926', line: '#363a4f', text: '#cad3f5', strong: '#f4f5fb', muted: '#8087a2',
    accent: '#c6a0f6', accentFg: '#181926', accentSoft: 'rgba(198,160,246,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(198,160,246,.26)', selectionMatch: 'rgba(238,212,159,.20)',
    selectionMatchSelected: 'rgba(238,212,159,.45)', gutterFg: '#6e738d', dirty: '#eed49f', cursor: '#f4dbd6',
    bracketPairs: ['#eed49f', '#c6a0f6', '#91d7e3'],
    syntax: s('#6e738d', '#c6a0f6', '#a6da95', '#f5a97f', '#8aadf4', '#eed49f', '#ed8796', '#eed49f', '#91d7e3', '#8aadf4', '#8bd5ca', '#f5a97f', '#f5a97f', '#cad3f5', '#a6da95', '#ed8796', '#eed49f'),
  },
  {
    id: 'catppuccin-frappe', name: 'Catppuccin Frappe', type: 'dark', bg: '#303446', panel: '#292c3c', panel2: '#414559',
    border: '#232634', line: '#414559', text: '#c6d0f5', strong: '#eef1fb', muted: '#838ba7',
    accent: '#ca9ee6', accentFg: '#232634', accentSoft: 'rgba(202,158,230,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(202,158,230,.26)', selectionMatch: 'rgba(229,200,144,.20)',
    selectionMatchSelected: 'rgba(229,200,144,.45)', gutterFg: '#737994', dirty: '#e5c890', cursor: '#f2d5cf',
    bracketPairs: ['#e5c890', '#ca9ee6', '#99d1db'],
    syntax: s('#737994', '#ca9ee6', '#a6d189', '#ef9f76', '#8caaee', '#e5c890', '#e78284', '#e5c890', '#99d1db', '#8caaee', '#81c8be', '#ef9f76', '#ef9f76', '#c6d0f5', '#a6d189', '#e78284', '#e5c890'),
  },
  {
    id: 'catppuccin-latte', name: 'Catppuccin Latte', type: 'light', bg: '#eff1f5', panel: '#e6e9ef', panel2: '#dce0e8',
    border: '#bcc0cc', line: '#d3d7e0', text: '#4c4f69', strong: '#303446', muted: '#73768c',
    accent: '#8839ef', accentFg: '#ffffff', accentSoft: 'rgba(136,57,239,.10)', activeLine: 'rgba(76,79,105,.05)',
    shadow: 'rgba(76,79,105,.16)', selection: 'rgba(136,57,239,.18)', selectionMatch: 'rgba(223,142,29,.18)',
    selectionMatchSelected: 'rgba(223,142,29,.42)', gutterFg: '#9ca0b0', dirty: '#df8e1d', cursor: '#dc8a78',
    bracketPairs: ['#df8e1d', '#8839ef', '#04a5e5'],
    syntax: s('#8c8fa1', '#8839ef', '#40a02b', '#fe640b', '#1e66f5', '#df8e1d', '#d20f39', '#df8e1d', '#04a5e5', '#1e66f5', '#179299', '#fe640b', '#fe640b', '#4c4f69', '#40a02b', '#d20f39', '#df8e1d'),
  },
  {
    id: 'gruvbox-dark', name: 'Gruvbox Dark', type: 'dark', bg: '#282828', panel: '#1d2021', panel2: '#3c3836',
    border: '#17191a', line: '#3c3836', text: '#ebdbb2', strong: '#fbf1c7', muted: '#928374',
    accent: '#fabd2f', accentFg: '#1d2021', accentSoft: 'rgba(250,189,47,.15)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(250,189,47,.24)', selectionMatch: 'rgba(131,165,152,.25)',
    selectionMatchSelected: 'rgba(131,165,152,.5)', gutterFg: '#7c6f64', dirty: '#fabd2f', cursor: '#fe8019',
    bracketPairs: ['#fabd2f', '#d3869b', '#83a598'],
    syntax: s('#928374', '#fb4934', '#b8bb26', '#d3869b', '#fabd2f', '#83a598', '#8ec07c', '#fabd2f', '#fe8019', '#83a598', '#83a598', '#d3869b', '#d3869b', '#ebdbb2', '#b8bb26', '#fb4934', '#fabd2f'),
  },
  {
    id: 'gruvbox-light', name: 'Gruvbox Light', type: 'light', bg: '#fbf1c7', panel: '#f2e5bc', panel2: '#ebdbb2',
    border: '#d5c4a1', line: '#e5d5ab', text: '#3c3836', strong: '#282828', muted: '#7c6f64',
    accent: '#af3a03', accentFg: '#fbf1c7', accentSoft: 'rgba(175,58,3,.10)', activeLine: 'rgba(60,56,54,.05)',
    shadow: 'rgba(60,56,54,.18)', selection: 'rgba(175,58,3,.16)', selectionMatch: 'rgba(66,123,88,.20)',
    selectionMatchSelected: 'rgba(66,123,88,.42)', gutterFg: '#a89984', dirty: '#b57614', cursor: '#af3a03',
    bracketPairs: ['#b57614', '#8f3f71', '#076678'],
    syntax: s('#928374', '#9d0006', '#79740e', '#8f3f71', '#b57614', '#076678', '#427b58', '#b57614', '#af3a03', '#076678', '#076678', '#8f3f71', '#8f3f71', '#3c3836', '#79740e', '#9d0006', '#b57614'),
  },
  {
    id: 'solarized-dark', name: 'Solarized Dark', type: 'dark', bg: '#002b36', panel: '#073642', panel2: '#0a4452',
    border: '#001f27', line: '#0a4452', text: '#93a1a1', strong: '#eee8d5', muted: '#657b83',
    accent: '#268bd2', accentFg: '#002b36', accentSoft: 'rgba(38,139,210,.18)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(38,139,210,.30)', selectionMatch: 'rgba(181,137,0,.25)',
    selectionMatchSelected: 'rgba(181,137,0,.5)', gutterFg: '#586e75', dirty: '#b58900', cursor: '#93a1a1',
    bracketPairs: ['#b58900', '#d33682', '#2aa198'],
    syntax: s('#586e75', '#859900', '#2aa198', '#d33682', '#268bd2', '#b58900', '#268bd2', '#b58900', '#859900', '#cb4b16', '#268bd2', '#d33682', '#d33682', '#93a1a1', '#2aa198', '#dc322f', '#b58900'),
  },
  {
    id: 'solarized-light', name: 'Solarized Light', type: 'light', bg: '#fdf6e3', panel: '#eee8d5', panel2: '#e6dfc9',
    border: '#d3cbb8', line: '#e3dcc8', text: '#586e75', strong: '#073642', muted: '#93a1a1',
    accent: '#268bd2', accentFg: '#fdf6e3', accentSoft: 'rgba(38,139,210,.12)', activeLine: 'rgba(38,139,210,.05)',
    shadow: 'rgba(7,54,66,.16)', selection: 'rgba(38,139,210,.18)', selectionMatch: 'rgba(181,137,0,.18)',
    selectionMatchSelected: 'rgba(181,137,0,.42)', gutterFg: '#93a1a1', dirty: '#b58900', cursor: '#586e75',
    bracketPairs: ['#b58900', '#d33682', '#2aa198'],
    syntax: s('#93a1a1', '#859900', '#2aa198', '#d33682', '#268bd2', '#b58900', '#268bd2', '#b58900', '#859900', '#cb4b16', '#268bd2', '#d33682', '#d33682', '#586e75', '#2aa198', '#dc322f', '#b58900'),
  },
  {
    id: 'monokai', name: 'Monokai', type: 'dark', bg: '#272822', panel: '#1e1f1c', panel2: '#3e3d32',
    border: '#191a17', line: '#3e3d32', text: '#f8f8f2', strong: '#ffffff', muted: '#90908a',
    accent: '#a6e22e', accentFg: '#1e1f1c', accentSoft: 'rgba(166,226,46,.14)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(166,226,46,.22)', selectionMatch: 'rgba(253,151,31,.22)',
    selectionMatchSelected: 'rgba(253,151,31,.48)', gutterFg: '#75715e', dirty: '#e6db74', cursor: '#f8f8f0',
    bracketPairs: ['#e6db74', '#ae81ff', '#66d9ef'],
    syntax: s('#75715e', '#f92672', '#e6db74', '#ae81ff', '#a6e22e', '#66d9ef', '#f92672', '#a6e22e', '#f92672', '#a6e22e', '#66d9ef', '#ae81ff', '#ae81ff', '#f8f8f2', '#e6db74', '#f92672', '#e6db74'),
  },
  {
    id: 'material-palenight', name: 'Material Palenight', type: 'dark', bg: '#292d3e', panel: '#232635', panel2: '#32374d',
    border: '#1b1e2b', line: '#32374d', text: '#a6accd', strong: '#d0d4ee', muted: '#676e95',
    accent: '#82aaff', accentFg: '#1b1e2b', accentSoft: 'rgba(130,170,255,.16)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(130,170,255,.26)', selectionMatch: 'rgba(255,203,107,.20)',
    selectionMatchSelected: 'rgba(255,203,107,.45)', gutterFg: '#565b7a', dirty: '#ffcb6b', cursor: '#ffcc00',
    bracketPairs: ['#ffcb6b', '#c792ea', '#89ddff'],
    syntax: s('#676e95', '#c792ea', '#c3e88d', '#f78c6c', '#82aaff', '#ffcb6b', '#f07178', '#ffcb6b', '#89ddff', '#82aaff', '#b2ccd6', '#f78c6c', '#f78c6c', '#a6accd', '#c3e88d', '#f07178', '#ffcb6b'),
  },
  {
    id: 'material-ocean', name: 'Material Ocean', type: 'dark', bg: '#0f111a', panel: '#090b10', panel2: '#1a1f33',
    border: '#06070b', line: '#1f2438', text: '#8f93a2', strong: '#d6deeb', muted: '#4b526d',
    accent: '#82aaff', accentFg: '#090b10', accentSoft: 'rgba(130,170,255,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.6)', selection: 'rgba(130,170,255,.26)', selectionMatch: 'rgba(255,203,107,.20)',
    selectionMatchSelected: 'rgba(255,203,107,.45)', gutterFg: '#3b4259', dirty: '#ffcb6b', cursor: '#ffcc00',
    bracketPairs: ['#ffcb6b', '#c792ea', '#89ddff'],
    syntax: s('#464b5d', '#c792ea', '#c3e88d', '#f78c6c', '#82aaff', '#ffcb6b', '#f07178', '#ffcb6b', '#89ddff', '#82aaff', '#b2ccd6', '#f78c6c', '#f78c6c', '#8f93a2', '#c3e88d', '#f07178', '#ffcb6b'),
  },
  {
    id: 'ayu-dark', name: 'Ayu Dark', type: 'dark', bg: '#0b0e14', panel: '#07090d', panel2: '#141821',
    border: '#05070a', line: '#1b2029', text: '#bfbdb6', strong: '#e6e1cf', muted: '#626a73',
    accent: '#e6b450', accentFg: '#0b0e14', accentSoft: 'rgba(230,180,80,.15)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.6)', selection: 'rgba(230,180,80,.22)', selectionMatch: 'rgba(57,186,230,.22)',
    selectionMatchSelected: 'rgba(57,186,230,.45)', gutterFg: '#4a5158', dirty: '#e6b450', cursor: '#e6b450',
    bracketPairs: ['#e6b450', '#d2a6ff', '#39bae6'],
    syntax: s('#565b66', '#ff8f40', '#aad94c', '#d2a6ff', '#ffb454', '#39bae6', '#39bae6', '#ffb454', '#f29668', '#39bae6', '#59c2ff', '#d2a6ff', '#d2a6ff', '#bfbdb6', '#aad94c', '#f07178', '#e6b450'),
  },
  {
    id: 'ayu-mirage', name: 'Ayu Mirage', type: 'dark', bg: '#1f2430', panel: '#1a1f29', panel2: '#282e3d',
    border: '#161a23', line: '#2c3342', text: '#cccac2', strong: '#f2f0e8', muted: '#707a8c',
    accent: '#ffcc66', accentFg: '#1f2430', accentSoft: 'rgba(255,204,102,.14)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(255,204,102,.20)', selectionMatch: 'rgba(115,208,255,.22)',
    selectionMatchSelected: 'rgba(115,208,255,.45)', gutterFg: '#5c6773', dirty: '#ffcc66', cursor: '#ffcc66',
    bracketPairs: ['#ffcc66', '#d4bfff', '#73d0ff'],
    syntax: s('#5c6773', '#ff8f40', '#d5ff80', '#d4bfff', '#ffd173', '#73d0ff', '#73d0ff', '#ffd173', '#f29e74', '#73d0ff', '#95e6cb', '#d4bfff', '#d4bfff', '#cccac2', '#d5ff80', '#f28779', '#ffcc66'),
  },
  {
    id: 'rose-pine', name: 'Rosé Pine', type: 'dark', bg: '#191724', panel: '#1f1d2e', panel2: '#26233a',
    border: '#14121e', line: '#2a273f', text: '#e0def4', strong: '#f5f3fb', muted: '#908caa',
    accent: '#c4a7e7', accentFg: '#191724', accentSoft: 'rgba(196,167,231,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(196,167,231,.24)', selectionMatch: 'rgba(246,193,119,.20)',
    selectionMatchSelected: 'rgba(246,193,119,.45)', gutterFg: '#6e6a86', dirty: '#f6c177', cursor: '#e0def4',
    bracketPairs: ['#f6c177', '#c4a7e7', '#9ccfd8'],
    syntax: s('#6e6a86', '#31748f', '#f6c177', '#ebbcba', '#9ccfd8', '#c4a7e7', '#eb6f92', '#f6c177', '#908caa', '#c4a7e7', '#9ccfd8', '#ebbcba', '#ebbcba', '#e0def4', '#f6c177', '#eb6f92', '#f6c177'),
  },
  {
    id: 'rose-pine-moon', name: 'Rosé Pine Moon', type: 'dark', bg: '#232136', panel: '#2a273f', panel2: '#393552',
    border: '#1c1a2c', line: '#393552', text: '#e0def4', strong: '#f5f3fb', muted: '#908caa',
    accent: '#c4a7e7', accentFg: '#232136', accentSoft: 'rgba(196,167,231,.16)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(196,167,231,.24)', selectionMatch: 'rgba(246,193,119,.20)',
    selectionMatchSelected: 'rgba(246,193,119,.45)', gutterFg: '#6e6a86', dirty: '#f6c177', cursor: '#e0def4',
    bracketPairs: ['#f6c177', '#c4a7e7', '#9ccfd8'],
    syntax: s('#6e6a86', '#3e8fb0', '#f6c177', '#ea9a97', '#9ccfd8', '#c4a7e7', '#eb6f92', '#f6c177', '#908caa', '#c4a7e7', '#9ccfd8', '#ea9a97', '#ea9a97', '#e0def4', '#f6c177', '#eb6f92', '#f6c177'),
  },
  {
    id: 'rose-pine-dawn', name: 'Rosé Pine Dawn', type: 'light', bg: '#faf4ed', panel: '#fffaf3', panel2: '#f2e9e1',
    border: '#dfd8d0', line: '#e8dfd7', text: '#575279', strong: '#26233a', muted: '#9893a5',
    accent: '#907aa9', accentFg: '#ffffff', accentSoft: 'rgba(144,122,169,.12)', activeLine: 'rgba(87,82,121,.045)',
    shadow: 'rgba(87,82,121,.16)', selection: 'rgba(144,122,169,.20)', selectionMatch: 'rgba(234,157,52,.20)',
    selectionMatchSelected: 'rgba(234,157,52,.42)', gutterFg: '#a8a3b3', dirty: '#ea9d34', cursor: '#575279',
    bracketPairs: ['#ea9d34', '#907aa9', '#56949f'],
    syntax: s('#9893a5', '#286983', '#ea9d34', '#d7827e', '#56949f', '#907aa9', '#b4637a', '#ea9d34', '#797593', '#907aa9', '#56949f', '#d7827e', '#d7827e', '#575279', '#ea9d34', '#b4637a', '#ea9d34'),
  },
  {
    id: 'everforest-dark', name: 'Everforest Dark', type: 'dark', bg: '#2d353b', panel: '#272e33', panel2: '#343f44',
    border: '#232a2e', line: '#3d484d', text: '#d3c6aa', strong: '#f0e9d8', muted: '#859289',
    accent: '#a7c080', accentFg: '#232a2e', accentSoft: 'rgba(167,192,128,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(167,192,128,.24)', selectionMatch: 'rgba(219,188,127,.22)',
    selectionMatchSelected: 'rgba(219,188,127,.45)', gutterFg: '#7a8478', dirty: '#dbbc7f', cursor: '#d3c6aa',
    bracketPairs: ['#dbbc7f', '#d699b6', '#7fbbb3'],
    syntax: s('#7a8478', '#e67e80', '#a7c080', '#d699b6', '#a7c080', '#dbbc7f', '#e69875', '#dbbc7f', '#83c092', '#a7c080', '#83c092', '#d699b6', '#d699b6', '#d3c6aa', '#a7c080', '#e67e80', '#dbbc7f'),
  },
  {
    id: 'everforest-light', name: 'Everforest Light', type: 'light', bg: '#fdf6e3', panel: '#f4f0d9', panel2: '#efebd4',
    border: '#d8d3ba', line: '#e6e2cc', text: '#5c6a72', strong: '#2d353b', muted: '#939f91',
    accent: '#8da101', accentFg: '#fdf6e3', accentSoft: 'rgba(141,161,1,.12)', activeLine: 'rgba(92,106,114,.05)',
    shadow: 'rgba(92,106,114,.16)', selection: 'rgba(141,161,1,.18)', selectionMatch: 'rgba(223,160,0,.20)',
    selectionMatchSelected: 'rgba(223,160,0,.42)', gutterFg: '#a6b0a0', dirty: '#dfa000', cursor: '#5c6a72',
    bracketPairs: ['#dfa000', '#df69ba', '#35a77c'],
    syntax: s('#939f91', '#f85552', '#8da101', '#df69ba', '#8da101', '#dfa000', '#f57d26', '#dfa000', '#35a77c', '#8da101', '#35a77c', '#df69ba', '#df69ba', '#5c6a72', '#8da101', '#f85552', '#dfa000'),
  },
  {
    id: 'kanagawa-wave', name: 'Kanagawa Wave', type: 'dark', bg: '#1f1f28', panel: '#16161d', panel2: '#2a2a37',
    border: '#15151c', line: '#363646', text: '#dcd7ba', strong: '#f2ecdc', muted: '#727169',
    accent: '#7e9cd8', accentFg: '#16161d', accentSoft: 'rgba(126,156,216,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.55)', selection: 'rgba(126,156,216,.24)', selectionMatch: 'rgba(200,192,147,.22)',
    selectionMatchSelected: 'rgba(200,192,147,.45)', gutterFg: '#54546d', dirty: '#c0a36e', cursor: '#c8c093',
    bracketPairs: ['#c0a36e', '#957fb8', '#7fb4ca'],
    syntax: s('#727169', '#957fb8', '#98bb6c', '#d27e99', '#7e9cd8', '#7fb4ca', '#e6c384', '#ffa066', '#7fb4ca', '#7e9cd8', '#e6c384', '#d27e99', '#d27e99', '#dcd7ba', '#98bb6c', '#e82424', '#c0a36e'),
  },
  {
    id: 'kanagawa-lotus', name: 'Kanagawa Lotus', type: 'light', bg: '#f2ecbc', panel: '#e7dba0', panel2: '#e4d794',
    border: '#c9bf8f', line: '#d8cea2', text: '#545464', strong: '#1f1f28', muted: '#8a8980',
    accent: '#4d699b', accentFg: '#f2ecbc', accentSoft: 'rgba(77,105,155,.12)', activeLine: 'rgba(84,84,100,.05)',
    shadow: 'rgba(84,84,100,.18)', selection: 'rgba(77,105,155,.18)', selectionMatch: 'rgba(119,105,0,.18)',
    selectionMatchSelected: 'rgba(119,105,0,.42)', gutterFg: '#a09c7f', dirty: '#77713f', cursor: '#545464',
    bracketPairs: ['#77713f', '#b35b79', '#4d699b'],
    syntax: s('#8a8980', '#624c83', '#6f894e', '#b35b79', '#4d699b', '#4d699b', '#cc6d00', '#cc6d00', '#4d699b', '#4d699b', '#b35b79', '#b35b79', '#b35b79', '#545464', '#6f894e', '#c84053', '#77713f'),
  },
  {
    id: 'night-owl', name: 'Night Owl', type: 'dark', bg: '#011627', panel: '#01111d', panel2: '#0b2942',
    border: '#010e18', line: '#1d3b53', text: '#d6deeb', strong: '#f0f6ff', muted: '#637777',
    accent: '#82aaff', accentFg: '#011627', accentSoft: 'rgba(130,170,255,.16)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.6)', selection: 'rgba(130,170,255,.26)', selectionMatch: 'rgba(255,203,107,.20)',
    selectionMatchSelected: 'rgba(255,203,107,.45)', gutterFg: '#4b6479', dirty: '#ffcb8b', cursor: '#80a4c2',
    bracketPairs: ['#ffcb8b', '#c792ea', '#7fdbca'],
    syntax: s('#637777', '#c792ea', '#ecc48d', '#f78c6c', '#82aaff', '#ffcb8b', '#7fdbca', '#addb67', '#7fdbca', '#82aaff', '#addb67', '#f78c6c', '#f78c6c', '#d6deeb', '#ecc48d', '#ef5350', '#ffcb8b'),
  },
  {
    id: 'cobalt2', name: 'Cobalt2', type: 'dark', bg: '#193549', panel: '#122738', panel2: '#1f4662',
    border: '#0e1f2d', line: '#1f4662', text: '#e1efff', strong: '#ffffff', muted: '#7f9bb3',
    accent: '#ffc600', accentFg: '#122738', accentSoft: 'rgba(255,198,0,.15)', activeLine: 'rgba(255,255,255,.045)',
    shadow: 'rgba(0,0,0,.55)', selection: 'rgba(255,198,0,.22)', selectionMatch: 'rgba(128,252,255,.22)',
    selectionMatchSelected: 'rgba(128,252,255,.45)', gutterFg: '#4f7a99', dirty: '#ffc600', cursor: '#ffc600',
    bracketPairs: ['#ffc600', '#ff9d00', '#80fcff'],
    syntax: s('#0088ff', '#ff9d00', '#3ad900', '#ff628c', '#ffc600', '#80fcff', '#ff9d00', '#ffc600', '#ff9d00', '#ffc600', '#ffc600', '#ff628c', '#ff628c', '#e1efff', '#3ad900', '#ff628c', '#ffc600'),
  },
  {
    id: 'horizon', name: 'Horizon', type: 'dark', bg: '#1c1e26', panel: '#16181d', panel2: '#2e303e',
    border: '#131418', line: '#2e303e', text: '#d5d8da', strong: '#f0f1f2', muted: '#6c6f93',
    accent: '#e95678', accentFg: '#1c1e26', accentSoft: 'rgba(233,86,120,.16)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.55)', selection: 'rgba(233,86,120,.24)', selectionMatch: 'rgba(250,190,102,.20)',
    selectionMatchSelected: 'rgba(250,190,102,.45)', gutterFg: '#6c6f93', dirty: '#fab795', cursor: '#e95678',
    bracketPairs: ['#fab795', '#b877db', '#25b0bc'],
    syntax: s('#6c6f93', '#e95678', '#fab795', '#fab795', '#25b0bc', '#26bbd9', '#e95678', '#fab795', '#e95678', '#e95678', '#25b0bc', '#fab795', '#fab795', '#d5d8da', '#29d398', '#e95678', '#fab795'),
  },
  {
    id: 'panda', name: 'Panda Syntax', type: 'dark', bg: '#292a2b', panel: '#222324', panel2: '#343536',
    border: '#1d1e1f', line: '#3a3b3c', text: '#e6e6e6', strong: '#ffffff', muted: '#757575',
    accent: '#6fc1ff', accentFg: '#222324', accentSoft: 'rgba(111,193,255,.16)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(111,193,255,.24)', selectionMatch: 'rgba(255,184,108,.20)',
    selectionMatchSelected: 'rgba(255,184,108,.45)', gutterFg: '#616161', dirty: '#ffb86c', cursor: '#ffb86c',
    bracketPairs: ['#ffb86c', '#ff75b5', '#6fc1ff'],
    syntax: s('#676b79', '#ff75b5', '#19f9d8', '#ffb86c', '#6fc1ff', '#ffb86c', '#ff75b5', '#ffb86c', '#ff9ac1', '#ffb86c', '#6fc1ff', '#ffb86c', '#ffb86c', '#e6e6e6', '#19f9d8', '#ff4b82', '#ffb86c'),
  },
  {
    id: 'synthwave-84', name: "Synthwave '84", type: 'dark', bg: '#262335', panel: '#1e1b2b', panel2: '#34294f',
    border: '#191624', line: '#3a2d56', text: '#f0e9f7', strong: '#ffffff', muted: '#8b7fa8',
    accent: '#ff7edb', accentFg: '#1e1b2b', accentSoft: 'rgba(255,126,219,.16)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.55)', selection: 'rgba(255,126,219,.24)', selectionMatch: 'rgba(254,228,104,.20)',
    selectionMatchSelected: 'rgba(254,228,104,.45)', gutterFg: '#6e6788', dirty: '#fee440', cursor: '#ff7edb',
    bracketPairs: ['#fee440', '#ff7edb', '#36f9f6'],
    syntax: s('#848bbd', '#ff7edb', '#fee440', '#f97e72', '#36f9f6', '#ff8b39', '#fe4450', '#fede5d', '#ff7edb', '#ff7edb', '#72f1b8', '#f97e72', '#f97e72', '#f0e9f7', '#72f1b8', '#fe4450', '#fee440'),
  },
  {
    id: 'shades-of-purple', name: 'Shades of Purple', type: 'dark', bg: '#2d2b55', panel: '#252350', panel2: '#3b3882',
    border: '#201e48', line: '#3b3882', text: '#ffffff', strong: '#ffffff', muted: '#a599e9',
    accent: '#fad000', accentFg: '#2d2b55', accentSoft: 'rgba(250,208,0,.16)', activeLine: 'rgba(255,255,255,.05)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(250,208,0,.22)', selectionMatch: 'rgba(166,127,255,.24)',
    selectionMatchSelected: 'rgba(166,127,255,.48)', gutterFg: '#8d85b8', dirty: '#fad000', cursor: '#fad000',
    bracketPairs: ['#fad000', '#ff7200', '#9effff'],
    syntax: s('#b362ff', '#ff9d00', '#a5ff90', '#ff628c', '#fad000', '#9effff', '#9effff', '#ff9d00', '#ff9d00', '#ff9d00', '#9effff', '#ff628c', '#ff628c', '#ffffff', '#a5ff90', '#ff628c', '#fad000'),
  },
  {
    id: 'zenburn', name: 'Zenburn', type: 'dark', bg: '#3f3f3f', panel: '#353535', panel2: '#4f4f4f',
    border: '#2e2e2e', line: '#555555', text: '#dcdccc', strong: '#ffffef', muted: '#8a8a7a',
    accent: '#8cd0d3', accentFg: '#2e2e2e', accentSoft: 'rgba(140,208,211,.16)', activeLine: 'rgba(255,255,255,.045)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(140,208,211,.24)', selectionMatch: 'rgba(240,223,175,.20)',
    selectionMatchSelected: 'rgba(240,223,175,.45)', gutterFg: '#7f7f6f', dirty: '#f0dfaf', cursor: '#f0dfaf',
    bracketPairs: ['#f0dfaf', '#dc8cc3', '#8cd0d3'],
    syntax: s('#7f9f7f', '#f0dfaf', '#cc9393', '#dca3a3', '#efef8f', '#dfdfbf', '#cc9393', '#dfdfbf', '#f0efd0', '#efef8f', '#dfdfbf', '#dca3a3', '#dca3a3', '#dcdccc', '#cc9393', '#cc9393', '#f0dfaf'),
  },
  {
    id: 'tomorrow-night', name: 'Tomorrow Night', type: 'dark', bg: '#1d1f21', panel: '#161819', panel2: '#282a2e',
    border: '#141516', line: '#373b41', text: '#c5c8c6', strong: '#eaeaea', muted: '#6b7177',
    accent: '#81a2be', accentFg: '#161819', accentSoft: 'rgba(129,162,190,.16)', activeLine: 'rgba(255,255,255,.04)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(129,162,190,.26)', selectionMatch: 'rgba(240,198,116,.20)',
    selectionMatchSelected: 'rgba(240,198,116,.45)', gutterFg: '#5d6165', dirty: '#f0c674', cursor: '#c5c8c6',
    bracketPairs: ['#f0c674', '#b294bb', '#8abeb7'],
    syntax: s('#6b7177', '#b294bb', '#b5bd68', '#de935f', '#81a2be', '#f0c674', '#cc6666', '#de935f', '#8abeb7', '#cc6666', '#cc6666', '#de935f', '#de935f', '#c5c8c6', '#b5bd68', '#cc6666', '#f0c674'),
  },
  {
    id: 'tomorrow', name: 'Tomorrow', type: 'light', bg: '#ffffff', panel: '#f2f2f2', panel2: '#e8e8e8',
    border: '#d6d6d6', line: '#e6e6e6', text: '#4d4d4c', strong: '#1a1a1a', muted: '#8e908c',
    accent: '#4271ae', accentFg: '#ffffff', accentSoft: 'rgba(66,113,174,.10)', activeLine: 'rgba(0,0,0,.035)',
    shadow: 'rgba(0,0,0,.14)', selection: 'rgba(66,113,174,.18)', selectionMatch: 'rgba(240,198,116,.24)',
    selectionMatchSelected: 'rgba(240,198,116,.48)', gutterFg: '#a5a5a3', dirty: '#f5871f', cursor: '#4d4d4c',
    bracketPairs: ['#f5871f', '#8959a8', '#3e999f'],
    syntax: s('#8e908c', '#8959a8', '#718c00', '#f5871f', '#4271ae', '#eab700', '#c82829', '#f5871f', '#3e999f', '#c82829', '#c82829', '#f5871f', '#f5871f', '#4d4d4c', '#718c00', '#c82829', '#eab700'),
  },
  {
    id: 'vitesse-dark', name: 'Vitesse Dark', type: 'dark', bg: '#121212', panel: '#0d0d0d', panel2: '#1c1c1c',
    border: '#0a0a0a', line: '#222222', text: '#dbd7ca', strong: '#f2efe8', muted: '#6b6b6b',
    accent: '#4d9375', accentFg: '#0d0d0d', accentSoft: 'rgba(77,147,117,.18)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.6)', selection: 'rgba(77,147,117,.26)', selectionMatch: 'rgba(229,180,108,.20)',
    selectionMatchSelected: 'rgba(229,180,108,.45)', gutterFg: '#4f4f4f', dirty: '#e5b46c', cursor: '#4d9375',
    bracketPairs: ['#e5b46c', '#b8a6e0', '#5da994'],
    syntax: s('#758575', '#4d9375', '#c98a7d', '#e5b46c', '#80a665', '#b8a6e0', '#4d9375', '#80a665', '#4d9375', '#4d9375', '#80a665', '#e5b46c', '#e5b46c', '#dbd7ca', '#c98a7d', '#cb7676', '#e5b46c'),
  },
  {
    id: 'vitesse-light', name: 'Vitesse Light', type: 'light', bg: '#ffffff', panel: '#f6f6f6', panel2: '#eeeeee',
    border: '#dedede', line: '#ebebeb', text: '#393a34', strong: '#1a1a1a', muted: '#9a9a94',
    accent: '#1c6b48', accentFg: '#ffffff', accentSoft: 'rgba(28,107,72,.10)', activeLine: 'rgba(0,0,0,.03)',
    shadow: 'rgba(0,0,0,.14)', selection: 'rgba(28,107,72,.16)', selectionMatch: 'rgba(176,116,22,.18)',
    selectionMatchSelected: 'rgba(176,116,22,.42)', gutterFg: '#b0b0aa', dirty: '#b07416', cursor: '#1c6b48',
    bracketPairs: ['#b07416', '#7a5ea8', '#1c6b48'],
    syntax: s('#a0a09a', '#1c6b48', '#b5691a', '#b07416', '#1c6b48', '#7a5ea8', '#1c6b48', '#b5691a', '#1c6b48', '#1c6b48', '#b5691a', '#b07416', '#b07416', '#393a34', '#b5691a', '#ab5959', '#b07416'),
  },
  {
    id: 'github-dark', name: 'GitHub Dark', type: 'dark', bg: '#0d1117', panel: '#010409', panel2: '#161b22',
    border: '#010409', line: '#21262d', text: '#c9d1d9', strong: '#f0f6fc', muted: '#8b949e',
    accent: '#58a6ff', accentFg: '#0d1117', accentSoft: 'rgba(88,166,255,.15)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.6)', selection: 'rgba(88,166,255,.26)', selectionMatch: 'rgba(187,128,9,.26)',
    selectionMatchSelected: 'rgba(187,128,9,.5)', gutterFg: '#484f58', dirty: '#d29922', cursor: '#58a6ff',
    bracketPairs: ['#e3b341', '#bc8cff', '#39c5cf'],
    syntax: s('#8b949e', '#ff7b72', '#a5d6ff', '#79c0ff', '#d2a8ff', '#ffa657', '#7ee787', '#79c0ff', '#ff7b72', '#79c0ff', '#79c0ff', '#79c0ff', '#79c0ff', '#c9d1d9', '#a5d6ff', '#ffa198', '#d29922'),
  },
  {
    id: 'github-dark-dimmed', name: 'GitHub Dark Dimmed', type: 'dark', bg: '#22272e', panel: '#1c2128', panel2: '#2d333b',
    border: '#1c2128', line: '#373e47', text: '#adbac7', strong: '#cdd9e5', muted: '#768390',
    accent: '#539bf5', accentFg: '#22272e', accentSoft: 'rgba(83,155,245,.15)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(83,155,245,.26)', selectionMatch: 'rgba(174,124,20,.26)',
    selectionMatchSelected: 'rgba(174,124,20,.5)', gutterFg: '#545d68', dirty: '#c69026', cursor: '#539bf5',
    bracketPairs: ['#daaa3f', '#b083f0', '#39c5cf'],
    syntax: s('#768390', '#f47067', '#96d0ff', '#6cb6ff', '#dcbdfb', '#f69d50', '#8ddb8c', '#6cb6ff', '#f47067', '#6cb6ff', '#6cb6ff', '#6cb6ff', '#6cb6ff', '#adbac7', '#96d0ff', '#ff938a', '#c69026'),
  },
  {
    id: 'github-light', name: 'GitHub Light', type: 'light', bg: '#ffffff', panel: '#f6f8fa', panel2: '#eaeef2',
    border: '#d0d7de', line: '#e4e8ed', text: '#1f2328', strong: '#0d1117', muted: '#656d76',
    accent: '#0969da', accentFg: '#ffffff', accentSoft: 'rgba(9,105,218,.10)', activeLine: 'rgba(9,105,218,.045)',
    shadow: 'rgba(31,35,40,.14)', selection: 'rgba(9,105,218,.18)', selectionMatch: 'rgba(255,215,0,.30)',
    selectionMatchSelected: 'rgba(255,215,0,.55)', gutterFg: '#8c959f', dirty: '#bc4c00', cursor: '#0969da',
    bracketPairs: ['#bf8700', '#8250df', '#1b7c83'],
    syntax: s('#6e7781', '#cf222e', '#0a3069', '#0550ae', '#8250df', '#953800', '#116329', '#0550ae', '#cf222e', '#0550ae', '#0550ae', '#0550ae', '#0550ae', '#1f2328', '#0a3069', '#cf222e', '#bc4c00'),
  },
  {
    id: 'quiet-light', name: 'Quiet Light', type: 'light', bg: '#f5f5f5', panel: '#ebebeb', panel2: '#e0e0e0',
    border: '#cfcfcf', line: '#e0e0e0', text: '#333333', strong: '#111111', muted: '#888888',
    accent: '#9769dc', accentFg: '#ffffff', accentSoft: 'rgba(151,105,220,.12)', activeLine: 'rgba(0,0,0,.04)',
    shadow: 'rgba(0,0,0,.15)', selection: 'rgba(151,105,220,.20)', selectionMatch: 'rgba(200,160,0,.22)',
    selectionMatchSelected: 'rgba(200,160,0,.45)', gutterFg: '#aaaaaa', dirty: '#b58900', cursor: '#333333',
    bracketPairs: ['#b58900', '#9769dc', '#2a9d8f'],
    syntax: s('#aaaaaa', '#9769dc', '#448c27', '#aa3731', '#9769dc', '#7a3e9d', '#9769dc', '#aa3731', '#777777', '#9769dc', '#aa3731', '#aa3731', '#aa3731', '#333333', '#448c27', '#aa3731', '#b58900'),
  },
  {
    id: 'atom-one-light', name: 'Atom One Light', type: 'light', bg: '#fafafa', panel: '#f0f0f0', panel2: '#e5e5e6',
    border: '#d0d0d0', line: '#e2e2e2', text: '#383a42', strong: '#1b1d22', muted: '#8a8d95',
    accent: '#4078f2', accentFg: '#ffffff', accentSoft: 'rgba(64,120,242,.12)', activeLine: 'rgba(0,0,0,.035)',
    shadow: 'rgba(0,0,0,.14)', selection: 'rgba(64,120,242,.20)', selectionMatch: 'rgba(193,132,0,.18)',
    selectionMatchSelected: 'rgba(193,132,0,.42)', gutterFg: '#9da5b4', dirty: '#c18401', cursor: '#526fff',
    bracketPairs: ['#c18401', '#a626a4', '#0184bc'],
    syntax: s('#a0a1a7', '#a626a4', '#50a14f', '#986801', '#4078f2', '#c18401', '#e45649', '#986801', '#0184bc', '#e45649', '#e45649', '#986801', '#986801', '#383a42', '#50a14f', '#e45649', '#c18401'),
  },
  {
    id: 'tokyo-night-light', name: 'Tokyo Night Light', type: 'light', bg: '#d5d6db', panel: '#cbccd1', panel2: '#c4c5ca',
    border: '#b4b5b9', line: '#c9cacf', text: '#343b58', strong: '#1b1e2b', muted: '#6a6f86',
    accent: '#34548a', accentFg: '#d5d6db', accentSoft: 'rgba(52,84,138,.12)', activeLine: 'rgba(52,84,138,.05)',
    shadow: 'rgba(52,84,138,.16)', selection: 'rgba(52,84,138,.18)', selectionMatch: 'rgba(150,80,0,.18)',
    selectionMatchSelected: 'rgba(150,80,0,.40)', gutterFg: '#8486a0', dirty: '#8f5e15', cursor: '#343b58',
    bracketPairs: ['#8f5e15', '#5a4a78', '#166775'],
    syntax: s('#8486a0', '#5a4a78', '#485e30', '#965027', '#34548a', '#166775', '#8c4351', '#965027', '#0f4b6e', '#34548a', '#166775', '#965027', '#965027', '#343b58', '#485e30', '#8c4351', '#8f5e15'),
  },
  {
    id: 'ayu-light', name: 'Ayu Light', type: 'light', bg: '#fcfcfc', panel: '#f3f4f5', panel2: '#eceef0',
    border: '#d8dade', line: '#e8eaed', text: '#5c6166', strong: '#1f2328', muted: '#9aa0a6',
    accent: '#fa8d3e', accentFg: '#ffffff', accentSoft: 'rgba(250,141,62,.12)', activeLine: 'rgba(0,0,0,.03)',
    shadow: 'rgba(0,0,0,.14)', selection: 'rgba(250,141,62,.20)', selectionMatch: 'rgba(57,158,214,.20)',
    selectionMatchSelected: 'rgba(57,158,214,.42)', gutterFg: '#b0b4b8', dirty: '#e08a1e', cursor: '#ff9940',
    bracketPairs: ['#e08a1e', '#a37acc', '#399ee6'],
    syntax: s('#a0a4a8', '#fa8d3e', '#86b300', '#a37acc', '#f2ae49', '#399ee6', '#fa8d3e', '#fa8d3e', '#ed9366', '#399ee6', '#399ee6', '#a37acc', '#a37acc', '#5c6166', '#86b300', '#f07171', '#e08a1e'),
  },
  {
    id: 'obsidian', name: 'Obsidian', type: 'dark', bg: '#0a0a0c', panel: '#050506', panel2: '#141418',
    border: '#000000', line: '#1c1c22', text: '#c9ccd4', strong: '#ffffff', muted: '#6f7480',
    accent: '#ff4f7b', accentFg: '#ffffff', accentSoft: 'rgba(255,79,123,.14)', activeLine: 'rgba(255,255,255,.03)',
    shadow: 'rgba(0,0,0,.6)', selection: 'rgba(255,79,123,.24)', selectionMatch: 'rgba(255,196,0,.16)',
    selectionMatchSelected: 'rgba(255,196,0,.42)', gutterFg: '#4e525c', dirty: '#ffb454', cursor: '#ff4f7b',
    bracketPairs: ['#ff4f7b', '#ffb454', '#5ad1ff'],
    syntax: s('#5f6570', '#ff6e9c', '#9be36d', '#ffb454', '#59c2ff', '#ffcb6b', '#ff6e9c', '#ffb454', '#7fd6ff', '#ff4f7b', '#ff8a65', '#ffb454', '#ffb454', '#c9ccd4', '#9be36d', '#ff6e9c', '#ffb454'),
  },
  {
    id: 'midnight-blue', name: 'Midnight Blue', type: 'dark', bg: '#0b1220', panel: '#070c16', panel2: '#131d31',
    border: '#050912', line: '#1b2740', text: '#c3cfe2', strong: '#f0f5ff', muted: '#7487a6',
    accent: '#4da3ff', accentFg: '#061020', accentSoft: 'rgba(77,163,255,.15)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(77,163,255,.26)', selectionMatch: 'rgba(255,203,107,.17)',
    selectionMatchSelected: 'rgba(255,203,107,.44)', gutterFg: '#4c5d7a', dirty: '#ffcb6b', cursor: '#4da3ff',
    bracketPairs: ['#ffcb6b', '#c792ea', '#7fdbca'],
    syntax: s('#56698a', '#c792ea', '#7ee787', '#ffcb6b', '#4da3ff', '#7fdbca', '#ff7b86', '#ffcb6b', '#89ddff', '#ff9cac', '#ff7b86', '#ffcb6b', '#ffcb6b', '#c3cfe2', '#7ee787', '#ff7b86', '#ffcb6b'),
  },
  {
    id: 'amber-night', name: 'Amber Night', type: 'dark', bg: '#1c1712', panel: '#14100c', panel2: '#2a221a',
    border: '#0e0b08', line: '#33291f', text: '#e0d3c2', strong: '#fff6ea', muted: '#988773',
    accent: '#f0a43c', accentFg: '#1c1204', accentSoft: 'rgba(240,164,60,.15)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(240,164,60,.26)', selectionMatch: 'rgba(120,190,255,.16)',
    selectionMatchSelected: 'rgba(120,190,255,.42)', gutterFg: '#6e6050', dirty: '#ff6b5e', cursor: '#f0a43c',
    bracketPairs: ['#f0a43c', '#b6d36a', '#7ab8ff'],
    syntax: s('#7a6c5a', '#ff8f5a', '#b6d36a', '#f0a43c', '#7ab8ff', '#e6c07b', '#ff6b5e', '#f0a43c', '#d4a5ff', '#ffb86c', '#e8a87c', '#f0a43c', '#f0a43c', '#e0d3c2', '#b6d36a', '#ff6b5e', '#f0a43c'),
  },
  {
    id: 'violet-dusk', name: 'Violet Dusk', type: 'dark', bg: '#1a1526', panel: '#120e1c', panel2: '#261f3a',
    border: '#0d0a16', line: '#312a48', text: '#d2c9e8', strong: '#f5f0ff', muted: '#8a7fa8',
    accent: '#b48cff', accentFg: '#140c26', accentSoft: 'rgba(180,140,255,.16)', activeLine: 'rgba(255,255,255,.035)',
    shadow: 'rgba(0,0,0,.5)', selection: 'rgba(180,140,255,.28)', selectionMatch: 'rgba(242,168,120,.16)',
    selectionMatchSelected: 'rgba(242,168,120,.42)', gutterFg: '#5d537a', dirty: '#f2a878', cursor: '#b48cff',
    bracketPairs: ['#f2a878', '#b48cff', '#6de3c2'],
    syntax: s('#6b6390', '#c99bff', '#a5e075', '#f2a878', '#8ab4ff', '#6de3c2', '#ff7eb6', '#f2a878', '#7fe3ff', '#ff9ccf', '#f2a878', '#f2a878', '#f2a878', '#d2c9e8', '#a5e075', '#ff7eb6', '#f2a878'),
  },
  {
    id: 'paper', name: 'Paper', type: 'light', bg: '#f7f2e7', panel: '#efe7d6', panel2: '#e5dbc6',
    border: '#d6c9ae', line: '#e3d8c2', text: '#3d3527', strong: '#1f1a12', muted: '#8a7c66',
    accent: '#b45309', accentFg: '#ffffff', accentSoft: 'rgba(180,83,9,.12)', activeLine: 'rgba(120,80,20,.05)',
    shadow: 'rgba(80,60,20,.18)', selection: 'rgba(180,83,9,.18)', selectionMatch: 'rgba(30,120,160,.16)',
    selectionMatchSelected: 'rgba(30,120,160,.36)', gutterFg: '#b0a189', dirty: '#c2410c', cursor: '#b45309',
    bracketPairs: ['#b45309', '#2f7d6e', '#8b5cf6'],
    syntax: s('#9c8f79', '#a1425c', '#2f7d4e', '#b45309', '#1d6fa3', '#7c5a1e', '#a1425c', '#b45309', '#2f7d6e', '#9d2f4e', '#7a4b1d', '#b45309', '#b45309', '#3d3527', '#2f7d4e', '#a1425c', '#c2410c'),
  },
  {
    id: 'mint-light', name: 'Mint Light', type: 'light', bg: '#f4fbf7', panel: '#e8f4ee', panel2: '#d9ebe2',
    border: '#bfdccd', line: '#d5e8de', text: '#243b32', strong: '#0f2620', muted: '#6b8a7e',
    accent: '#0f9d76', accentFg: '#ffffff', accentSoft: 'rgba(15,157,118,.12)', activeLine: 'rgba(15,120,90,.045)',
    shadow: 'rgba(15,80,60,.16)', selection: 'rgba(15,157,118,.18)', selectionMatch: 'rgba(200,130,20,.16)',
    selectionMatchSelected: 'rgba(200,130,20,.38)', gutterFg: '#93b1a5', dirty: '#c47b0a', cursor: '#0f9d76',
    bracketPairs: ['#0f9d76', '#3b82f6', '#c47b0a'],
    syntax: s('#7f9e92', '#0e7c66', '#1a7f37', '#c47b0a', '#2563eb', '#0e7490', '#be185d', '#b45309', '#0e7490', '#0f766e', '#7c3aed', '#b45309', '#b45309', '#243b32', '#1a7f37', '#be185d', '#c47b0a'),
  },
];

export const THEME_BY_ID = new Map(BUILTIN_THEMES.map((t) => [t.id, t]));

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `rgb(${c(r1, r2)},${c(g1, g2)},${c(b1, b2)})`;
}

export function withCustomThemes(list: unknown[]): ThemeDefinition[] {
  const custom: ThemeDefinition[] = [];
  for (const raw of list || []) {
    try {
      const t = raw as Partial<ThemeDefinition>;
      if (t && typeof t.id === 'string' && typeof t.bg === 'string' && t.syntax) {
        custom.push(t as ThemeDefinition);
      }
    } catch { /* ignore */ }
  }
  return [...BUILTIN_THEMES, ...custom];
}

/** Import a VS Code colour theme JSON into our ThemeDefinition. */
export function importVscodeTheme(json: any, fallbackId: string): ThemeDefinition {
  const colors: Record<string, string> = json.colors || {};
  const type: 'dark' | 'light' = json.type === 'light' ? 'light' : 'dark';
  const bg = colors['editor.background'] || (type === 'dark' ? '#1e1e1e' : '#ffffff');
  const fg = colors['editor.foreground'] || (type === 'dark' ? '#d4d4d4' : '#333333');
  const accent = colors['focusBorder'] || colors['button.background'] || colors['textLink.foreground'] || (type === 'dark' ? '#4fc1ff' : '#005fb8');
  const panel = colors['sideBar.background'] || (type === 'dark' ? '#252526' : '#f3f3f3');
  const border = colors['panel.border'] || colors['sideBar.border'] || (type === 'dark' ? '#181818' : '#d4d4d4');
  const line = colors['editorLineNumber.foreground'] || (type === 'dark' ? '#3a3a3a' : '#e5e5e5');
  const muted = colors['descriptionForeground'] || (type === 'dark' ? '#8a8a8a' : '#717171');
  const sel = colors['editor.selectionBackground'] || (type === 'dark' ? 'rgba(38,79,120,.5)' : 'rgba(173,214,255,.6)');
  const activeLine = colors['editor.lineHighlightBackground'] || (type === 'dark' ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.04)');
  const syntax: SyntaxColors = {
    comment: type === 'dark' ? '#6a9955' : '#008000', keyword: type === 'dark' ? '#569cd6' : '#0000ff',
    string: type === 'dark' ? '#ce9178' : '#a31515', number: type === 'dark' ? '#b5cea8' : '#098658',
    bool: type === 'dark' ? '#569cd6' : '#0000ff', function: type === 'dark' ? '#dcdcaa' : '#795e26',
    type: type === 'dark' ? '#4ec9b0' : '#267f99', class: type === 'dark' ? '#4ec9b0' : '#267f99',
    variable: fg, parameter: fg, property: type === 'dark' ? '#9cdcfe' : '#001080',
    operator: fg, punctuation: fg, tag: type === 'dark' ? '#569cd6' : '#800000',
    attribute: type === 'dark' ? '#9cdcfe' : '#e50000', heading: type === 'dark' ? '#569cd6' : '#000080',
    link: type === 'dark' ? '#4fc1ff' : '#0000ff', url: type === 'dark' ? '#4fc1ff' : '#0000ff',
    invalid: '#f44747', meta: type === 'dark' ? '#c586c0' : '#af00db', constant: type === 'dark' ? '#4fc1ff' : '#0070c1',
    regexp: type === 'dark' ? '#d16969' : '#811f3f', escape: type === 'dark' ? '#d7ba7d' : '#ee0000',
    inserted: '#3fb950', deleted: '#f85149', changed: '#e2b340',
  };
  const scopeMap: [RegExp, keyof SyntaxColors][] = [
    [/^comment/, 'comment'], [/^string/, 'string'], [/^constant\.numeric|^constant\.character/, 'number'],
    [/^constant\.language/, 'bool'], [/^constant/, 'constant'], [/^keyword|^storage\.type\.primitive/, 'keyword'],
    [/^storage/, 'keyword'], [/^entity\.name\.function|^support\.function/, 'function'], [/^entity\.name\.class|^entity\.name\.type|^support\.class|^support\.type/, 'type'],
    [/^entity\.name\.tag|^entity\.name\.section/, 'tag'], [/^entity\.other\.attribute-name/, 'attribute'],
    [/^variable\.other\.readwrite|^variable\.other\.property|^support\.type\.property-name/, 'property'],
    [/^variable\.parameter/, 'parameter'], [/^variable/, 'variable'], [/^entity\.name\.constant/, 'constant'],
    [/^entity\.name/, 'class'], [/^meta\.tag/, 'tag'], [/^punctuation|^meta\.brace/, 'punctuation'],
    [/^keyword\.operator|^storage\.type/, 'operator'], [/^markup\.heading/, 'heading'], [/^markup\.underline\.link/, 'link'],
    [/^markup\.inserted/, 'inserted'], [/^markup\.deleted/, 'deleted'], [/^markup\.changed/, 'changed'], [/^invalid/, 'invalid'],
    [/^support\.constant/, 'constant'], [/^meta/, 'meta'],
  ];
  const tokenColors: any[] = Array.isArray(json.tokenColors) ? json.tokenColors : [];
  for (const tc of tokenColors) {
    if (!tc || !tc.settings || typeof tc.settings.foreground !== 'string') continue;
    const scopes = Array.isArray(tc.scope) ? tc.scope : typeof tc.scope === 'string' ? tc.scope.split(',') : [];
    const c = tc.settings.foreground;
    for (const sc of scopes) {
      const sTrim = sc.trim();
      for (const [re, key] of scopeMap) {
        if (re.test(sTrim)) { (syntax as any)[key] = c; break; }
      }
    }
  }
  const id = fallbackId;
  const name = typeof json.name === 'string' ? json.name : 'Imported Theme';
  const isHex = (c: string) => /^#[0-9a-fA-F]{3,8}$/.test(c);
  const base = isHex(bg) ? bg : (type === 'dark' ? '#1e1e1e' : '#ffffff');
  const strong = type === 'dark' ? mix(fg, '#ffffff', 0.5) : mix(fg, '#000000', 0.5);
  return {
    id, name, type, bg: base, panel: isHex(panel) ? panel : base, panel2: mix(isHex(panel) ? panel : base, fg, 0.08),
    border: isHex(border) ? border : mix(base, fg, 0.15), line: isHex(line) ? line : mix(base, fg, 0.14),
    text: fg, strong, muted: isHex(muted) ? muted : mix(fg, base, 0.35),
    accent: isHex(accent) ? accent : '#4fc1ff', accentFg: type === 'dark' ? '#0d1117' : '#ffffff',
    accentSoft: isHex(accent) ? rgba(accent, 0.16) : 'rgba(79,193,255,.16)', activeLine,
    shadow: 'rgba(0,0,0,.45)', selection: sel, selectionMatch: 'rgba(234,92,0,.22)', selectionMatchSelected: 'rgba(234,92,0,.45)',
    gutterFg: muted, dirty: '#e2b340', cursor: colors['editorCursor.foreground'] || accent,
    bracketPairs: ['#e5c07b', '#c678dd', '#56b6c2'], syntax, custom: true,
  };
}

/** Apply theme as CSS variables + attributes on documentElement. */
export function applyThemeVars(theme: ThemeDefinition): void {
  const root = document.documentElement;
  root.setAttribute('data-theme-type', theme.type);
  root.setAttribute('data-theme-id', theme.id);
  const v = (k: string, val: string) => root.style.setProperty(k, val);
  v('--page-bg', theme.type === 'dark' ? mix(theme.bg, '#000000', 0.35) : mix(theme.bg, '#000000', 0.08));
  v('--bg', theme.bg);
  v('--panel', theme.panel);
  v('--panel-2', theme.panel2);
  v('--border', theme.border);
  v('--line', theme.line);
  v('--text', theme.text);
  v('--strong', theme.strong);
  v('--muted', theme.muted);
  v('--accent', theme.accent);
  v('--accent-fg', theme.accentFg);
  v('--accent-soft', theme.accentSoft);
  v('--active-line', theme.activeLine);
  v('--shadow', theme.shadow);
  v('--selection', theme.selection);
  v('--gutter-fg', theme.gutterFg);
  v('--dirty', theme.dirty);
  v('--cursor', theme.cursor);
  v('--scrollbar-thumb', theme.type === 'dark' ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.20)');
  v('--scrollbar-thumb-hover', rgba(theme.accent, 0.65));
  v('--scrollbar-thumb-active', theme.accent);
  const syn = theme.syntax;
  v('--kw', syn.keyword); v('--str', syn.string); v('--num', syn.number); v('--cm', syn.comment);
  v('--fn', syn.function); v('--type', syn.type); v('--hd', syn.heading); v('--prop', syn.property);
  v('--op', syn.operator); v('--punct', syn.punctuation); v('--tag', syn.tag); v('--attr', syn.attribute);
  v('--bool', syn.bool); v('--ins', syn.inserted); v('--del', syn.deleted); v('--chg', syn.changed);
  v('--bracket-0', theme.bracketPairs[0]); v('--bracket-1', theme.bracketPairs[1]); v('--bracket-2', theme.bracketPairs[2]);
  v('--indent-guide', theme.type === 'dark' ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.08)');
  v('--indent-guide-active', theme.type === 'dark' ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.25)');
  v('--search-match', theme.selectionMatch);
  v('--search-match-selected', theme.selectionMatchSelected);
  const ansi = theme.type === 'dark'
    ? ['#5c6370', '#e06c75', '#98c379', '#e5c07b', '#61afef', '#c678dd', '#56b6c2', '#dcdfe4',
       '#7f8694', '#ff7b86', '#b5e890', '#ffd68a', '#82c8ff', '#e2a4ff', '#7fe3ef', '#ffffff']
    : ['#383a42', '#e45649', '#50a14f', '#c18401', '#4078f2', '#a626a4', '#0184bc', '#696c77',
       '#9aa0aa', '#e45649', '#50a14f', '#986801', '#4078f2', '#a626a4', '#0184bc', '#202227'];
  ansi.forEach((col, i) => {
    const n = i < 8 ? ansi0(i) : `bright-${ansi0(i - 8)}`;
    v(`--ansi-${n}`, col);
  });
  v('--bg-rgb', theme.type === 'dark' ? '20,22,26' : '235,238,242');
}

const ansi0 = (i: number) => ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'][i];

export function defaultThemeFor(type: 'dark' | 'light'): ThemeDefinition {
  return THEME_BY_ID.get(type === 'dark' ? 'one-dark' : 'one-light')!;
}
