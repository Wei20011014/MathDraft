# MathDraft · 墨算

Write formulas visually, edit the LaTeX alongside them, and copy the result into Overleaf. Each new draft starts in math mode. Press Enter for another line, Esc for prose, or type `\lambda` to use the command picker.

## Desktop downloads

Get the latest builds from [GitHub Releases](https://github.com/Wei20011014/MathDraft/releases/latest).

| Platform | Package |
| --- | --- |
| Windows x64 | Run the `Windows-x64-Setup.exe` installer. |
| macOS, Apple silicon and Intel | Open the `macOS-universal.dmg` disk image and drag MathDraft into Applications. |
| Browser | Extract the offline ZIP and open `MathDraft.html`. |

These are preview builds without a verified publisher certificate or Apple notarization. If your system blocks the desktop app, the offline HTML version is also available.

Choose **English**, **简体中文**, or **Deutsch** using the globe button. English is the default. The sidebar examples cover derivatives and rotations. To explore propagators and loop corrections, import `MathDraft-QFT.json` from the release using **More → Import backup**.

The calculator multiplies real and complex matrices. The drawing pad supports diagrams and editable math labels. PDF exports include chapter and section bookmarks.

Drafts stay on your device. The desktop app, the browser, and **Workspace → Local account** each have separate storage. Use **Back up all drafts** and **Import backup** to transfer a notebook. No GitHub login is needed to use MathDraft.

## 中文使用指南

从[发布页](https://github.com/Wei20011014/MathDraft/releases/latest)选择对应系统的安装包。桌面版内置运行环境，打开后直接写公式。点「工作区 → 本机账号」可以进入独立的本机账号空间。桌面版和浏览器版分别保存草稿，换版本或换电脑时请先备份再导入。当前为未通过开发者证书签名和 Apple 公证的预览版，若系统限制打开，可使用离线网页。

## 语言与矩阵计算器

右上角地球图标可切换 English、简体中文和 Deutsch。首次使用默认英文。选择与草稿分开保存在当前浏览器中。切换时不改写标题、示例正文、手写标注或 LaTeX。内置符号可用三种语言搜索。

1. 点地球旁的计算器图标。若当前公式里已有矩阵，自动提取前两个作为 A 和 B。也可以直接逐格填写，或将整段矩阵 LaTeX 粘贴到输入框中。
2. 每个矩阵上方依次是行数、列数。改完按 Enter 确认。A 的列数应等于 B 的行数。每个矩阵（包括结果）最多 1024 格。缩小尺寸会去掉超出范围的单元格。
3. 按 Tab 跳到下一空格。可输入实数、虚数单位 `i`、`1+2i`、分数和平方根等。小数与分数按有理数精算，π 和无理根取近似值。暂不支持含未知变量的符号运算。
4. 填完自动显示 A × B。可复制乘积 LaTeX，或插入乘积、完整算式。用「泡利矩阵示例」验证 `\sigma_x\sigma_y=i\sigma_z`，点击交换按钮可查看反序乘积。关闭窗口会放弃未插入的计算器内容。

「结构」中的上标和下标按钮均留出两个空位，先填底数，再按 Tab 填指标。原求和旁新增「求和 · 仅下限」，插入 `\sum\limits_{}`。

## 公式排版工具

在公式里点击或选中内容，就可以使用底部符号上方的一排工具。

- 多行公式默认靠左起笔，左、中、右位置随草稿保存，阅读模式与 PDF 同步。复制到论文后，整块公式的位置由论文模板控制。行内公式仍随正文排版。
- 「等号对齐」把各行最外层的第一个等号作为对齐点，并写入 `&`。切回左、中、右时会合并普通两列，保留矩阵内部和手动设置的多列。已有草稿中的显式对齐点默认保留。
- 选中符号后可修改字体、字号、粗斜体和颜色。无选区时会影响后续输入。「清除格式」保留内容，未选中时作用于当前整条公式。「清空公式」只清除正在编辑的公式，可撤销。
- 字体菜单含正体、无衬线、等宽、花体、黑板粗体和哥特体。使用颜色时在 Overleaf 导言区加载 `\usepackage{xcolor}`。字号命令在数学模式下的效果依赖排版环境，可能与墨算预览有差异。

面向 Overleaf 写作的数学草稿本交互原型。支持中文说明、行内公式、多行推导与手绘图片混排，可在本地导出带章节书签的 PDF。新建草稿直接进入数学输入，可在公式和文字之间切换。

## 本机独立账号试用版

打开 [本机账号版](http://127.0.0.1:5174/) 前，先运行 `启动墨算账号版.cmd`（Windows）或 `Start-MathDraft.command`（macOS）。需要 Node.js，建议 22 或更高版本。首次使用设置单个本机用户名和密码，右上角「⋯」可改密和退出。登录版使用独立地址，与原本地预览、离线版及线上站点的草稿分开保存。注意密码无法找回，请定期导出备份。

在源码目录可运行 `pnpm build:account` 生成 `release/MathDraft-Local.zip`，然后用 `pnpm account` 启动。详见 [本机账号版说明](local-account/README.md)。

## 普通版试用

构建后，直接打开 `release/MathDraft.html`。页面包含编辑器与数学字体，核心编辑功能不需要联网。推荐使用最新版 Safari、Chrome 或 Edge。

开发预览启动后打开 <http://127.0.0.1:5173/>。

1. 点击「新建草稿」直接写公式，按 Enter 换行，按 Esc 或「文字」写说明。点「插入」可添加行内公式或多行推导。已有草稿保持原样，初次使用时示例在左侧。
2. 点击公式，直接在公式中移动光标、修改分子分母或插入结构。
3. 右侧「当前公式」支持修改源码；「全文源码」显示将要导出的全部内容。
4. 「粘贴 LaTeX」可以插入单条公式，也可把文字与公式片段导入为新草稿。
5. 「复制 LaTeX」复制全文；也可复制当前公式或所选内容。
6. 「符号库」提供分类、搜索、收藏和自定义模板，点击即可插入到当前公式或草稿。
7. 「手绘画板」可以画示意图，插入到草稿后仍能再次打开修改。
8. 右上角「⋯」菜单提供「导出 PDF」「导出 LaTeX 与图片」、仅导出 `.tex`、全部草稿 JSON 备份，以及备份恢复。
9. 右键点击底部面板、符号库或收藏中的符号，第一行设置快捷键，第二行查看或复制 TeX 命令。点击工具栏的键盘图标可统一管理快捷键。

## 输入与收藏

- 草稿和画板的数学输入框中，键入 `\` 会在光标附近横排显示常用符号。继续输入字母可筛选命令。例如键入 `\l` 后按 `3` 可插入 λ。也可点击预览，或用左右方向键选择后按 Enter。按 Esc 先收起候选，再按 Esc 回到正文。
- 底部四行面板提供 12 组、552 个快捷入口。滚轮横移，点分类跳转，点「全览」铺开各组。悬停放大，单击插入，Tab 逐个填写空位。点右边的箭头可收起面板。
- 在底部「符号库」点亮星标，或将当前公式保存为自定义模板。右侧「收藏」按类别显示模板，可搜索并连续插入。点「×」返回 LaTeX 源码。
- 新草稿中空白的初始公式不会保存、复制或占用编号。按 Esc、点「文字」或插入章节可以直接从文字开始。

## 章节与公式编号

在「编辑」模式下打开工具栏的「章节」菜单。选择「新建章」或「新建节」，输入标题后按 Enter 继续写正文。在段落开头新建标题时，标题插在该段之前。也可以把光标放在已有文字中，选择「章标题」「节标题」或「正文」直接转换。标题序号由编辑器生成，无需手工输入。

在「编辑」和「阅读」模式下都能通过目录跳转。每份草稿单独保存编号偏好。

| 预览方式 | 第 1 章第 1 节 | 第 1 章第 2 节 | 第 2 章第 1 节 |
| --- | --- | --- | --- |
| 按章（默认） | (1.1)、(1.2) | (1.3) | (2.1) |
| 按节 | (1.1.1)、(1.1.2) | (1.2.1) | (2.1.1) |
| 连续 | (1)、(2) | (3) | (4) |

每组推导只在最后一行显示一个编号。行内公式和旧版 `$$` 公式不计入编号。首章前的公式从 (1) 开始。按节模式下，如果本章还没有节标题，先使用章号和公式号。未建章时直接插入的节按顶层标题编号。

为兼容 Overleaf 常用的 `article` 和 `ctexart` 模板，章、节分别导出为 `\section{标题}`、`\subsection{标题}`。导入时请将标题命令单独放一行。若片段包含 `\chapter`，则用 `\chapter` 和 `\section` 作为这两级标题，导出时统一为文章格式。预览编号不会生成额外的 `\tag` 或修改论文的计数器。

## 导出 PDF

打开要导出的草稿，点击右上角「⋯ → 导出 PDF」。浏览器在本地生成 A4 文档，保留草稿标题、正文、公式编号、插图、图号和图注，每页底部显示页码。完成时会提示页数和书签数。离线版也能直接导出。

PDF 阅读器的「目录」或「书签」侧栏中，每章都有一个书签，展开后能看到该章的各节。点击书签即可跳到对应标题。首章之前的节单独列在顶层。没有章、节标题时，会用草稿标题生成一个指向首页的书签。要调整书签，请在编辑器的「章节」菜单中设置章标题或节标题，再重新导出。

正文可选择和搜索。公式与插图以图像嵌入，排版失败的公式保留为 LaTeX 源码并在导出时提示。若要在 Overleaf 继续编辑，请另用「导出 LaTeX 与图片」。

## 量子场论示例

微积分与线性代数示例默认以英文编写。旧版里未经编辑的两份内置示例会更新为英文，自己改过的版本会保留。导入过的草稿不会随示例更新。

在「更多 → 导入草稿备份」中选择离线包内的 `MathDraft-QFT.json`，即可单独导入英文示例《Quantum Field Theory Notes》。这份示例包含 4 章、10 节、75 条行内公式和 30 组推导。也可以将 `qft-derivations.tex` 的正文粘贴到「粘贴 LaTeX → 导入文字与公式」。两种方式都会新增一份草稿。

在 Overleaf 中上传 `QFT-Overleaf.zip`，或把 `main.tex` 和 `qft-derivations.tex` 放在同一目录。选择 pdfLaTeX 编译主文件。示例用到了 `amsmath` 和 `amssymb`。行首对易子会自动加空组，避免被解释为上一行的行距。可视化编辑后，费曼斜杠、矩阵元的竖线和粗体矢量会保留为标准 LaTeX 写法。

## 公式快捷键

在草稿和画板的可视化数学环境中，直接输入 `in`、`sin`、`pi` 等字母时会保留原样。输入 `\in` 或 `\pi` 后按空格确认命令，即可得到 ∈ 或 π。已有草稿中的符号会保留。

默认在公式的数学模式中启用以下组合：

| 快捷键 | 操作 |
| --- | --- |
| Ctrl+F | 插入分数，将选中内容或紧邻左侧的项放入分子 |
| Ctrl+H | 进入当前基底的上标 |
| Ctrl+L | 进入当前基底的下标 |

设置中可以重新录入组合键、禁用绑定或恢复默认，也可以把符号库模板及自定义 LaTeX 绑定到快捷键。重复绑定会提示冲突。Ctrl 与 macOS 的 Command 分别设置，不自动互换；公式之外的文字、源码和只读预览不触发这些符号快捷键。浏览器或操作系统先行占用的组合键可改用其他组合。

## 数学与理论物理符号库

草稿和画板文字共用 24 类、725 个内置符号和模板。可按符号、中英德名称或 LaTeX 命令搜索。输入 `QM` 或 `QFT` 可跨分类浏览，多个词用空格分开，如 `QFT 传播子`、`Pauli x`。命令区分大小写，`\Gamma` 和 `\gamma` 分开查找。

右键点击 ϕ、φ、Φ，第二行分别显示 `\phi`、`\varphi`、`\Phi`。结构模板复制为带空参数的 TeX，例如 `\frac{}{}`。各组命令详见随包附带的 `MathDraft-快捷符号.md`。标有「需扩展」的围道积分在 Overleaf 中需要相应的命令定义，带圈数字等 Unicode 字符需要编译器和字体支持。

- 量子力学包括表象、密度矩阵、投影、谐振子、自旋与角动量。可插入单个升降算符，也可直接插入它对数态的作用。选材参考 [MIT 量子力学讲义](https://ocw.mit.edu/courses/8-05-quantum-physics-ii-fall-2013/pages/lecture-notes/)。
- 量子场论包括场与时空、旋量与 γ 矩阵、规范场、传播子、散射与衰变、路径积分与重整化。选材参考 [剑桥 David Tong 量子场论讲义](https://www.damtp.cam.ac.uk/user/tong/qft.htm)、[MIT 路径积分讲义](https://ocw.mit.edu/courses/8-323-relativistic-quantum-field-theory-i-spring-2023/mit8_323_s23_rec05.pdf) 和 [PDG 运动学综述](https://pdg.lbl.gov/2024/reviews/rpp2024-rev-kinematics.pdf)。
- 相对论公式采用自然单位 ℏ = c = 1 和度规 (+, −, −, −)。散射过程按 p₁ + p₂ → p₃ + p₄ 标记。QED 顶角对应 `D_\mu=\partial_\mu+ieA_\mu`。费曼斜杠使用 `\not p`，无需额外的 `slashed` 宏包。

- 支持求和、连乘、积分、矩阵，以及 bra、ket、内积、外积、矩阵元和期望值等结构。
- Dirac 记号使用标准 LaTeX 定界符，不依赖额外的 `\bra`、`\ket` 宏。
- 插入带占位符的模板后，按 Tab 逐个填写。
- 矩阵组中带省略号的矩阵和向量可自定尺寸。点格子直接插入，或输入行数和列数后按 Enter。行向量只需填列数，列向量只需填行数。单次最多插入 1024 格。超过 10 列时自动使用 `array` 保持列数。独立的省略号仍可作为公式内容插入。
- 点击星标加入收藏；选中草稿中的公式后，可在符号库中命名并保存为自定义模板。

## 手绘画板

打开「手绘画板」，选择工具后在纸上拖动，也可以单击放置默认大小的图形。画纸支持方格、点阵和白纸，尺寸为 1000 × 600。鼠标、触控笔和手指均可操作。

- **图形**可选圆形、椭圆、正方形、矩形、三角形和菱形。描边和填充的颜色可分别设置。选择斜杠色块可取消填充，彩色圆环可自定义颜色。
- **线条**可选直线、箭头、虚线、波浪线和锯齿线。拖动端点改变方向和长度，按住 Shift 可以限制为水平、垂直或 45° 斜线。坐标系带有刻度和正方向箭头，拖动轴线可移动整个坐标系。
- **选择**对象后拖动主体可移动，拖动控制点可变形，按住 Shift 拖动可等比缩放。选中后用方向键微调，Shift 配合方向键每次移动 10 像素。重叠时可以通过「全部对象」选取，再置顶或置底。
- **文字**工具可在点选的位置添加文字框。边写边点「行内」插入公式，点「多行推导」插入单行或多行 `align`。公式里按 Esc 或点「文字」返回正文，继续写下说明。也可以把带 `$…$`、`$$…$$` 和 `align` 的文字直接粘贴到框内。
- 选中公式时可以修改下方的 LaTeX 源码，也可用符号库和自定义快捷键。推导中按 Enter 换行，行首按 Backspace 退回上一行。行内公式与文字共用基线，推导按 `&` 对齐，图内公式不占用正文公式编号。
- 点「完成」或按 Ctrl / ⌘ + Enter 保存整个文字框。双击标注可再次编辑，拖动右下角等比缩放，或在属性栏调整字号与颜色。每个文字框的 LaTeX 源码最多 6000 个字符，单条公式最多 2000 个字符。过长时可拆成多个文字框。
- **画笔和橡皮擦**保留手绘功能。橡皮擦按笔迹位置擦除。整个对象可用 Delete 或 Backspace 删除，也可以复制。画板支持撤销、重做及可撤销的清空。

填写图注并「插入到草稿」。在编辑模式下双击草稿中的图片，或点「编辑画图」，可重新修改各个对象。点「更新草稿图片」后修改才会写回原稿。请保留草稿或 JSON 备份以便后续编辑，下载的 PNG 是合成图片。

预览中的图片独立按章计数。第一章使用「图 1.1」「图 1.2」，第二章从「图 2.1」开始。首章前显示「图 1」「图 2」。节标题和公式的编号偏好都不会重置图号。图号不会写入 PNG 或 LaTeX 图注，Overleaf 按目标模板编号。

## 输出约定

- 行内：`$...$`
- 单行或多行推导：`\begin{align}...\end{align}`，外层不加 `$$`。
- 推导内按 Enter 新增一行，源码自动加入 `\\`；除最后一行外，每行自动添加 `\nonumber`，因此整段推导只显示一个编号。
- 在空推导行或行首按 Backspace，可删除该行或与上一行合并；各列内容保留，编号随之更新，支持撤销与重做。分式、矩阵内部的普通回退仍按其结构编辑。
- 数学模式下按空格插入 `\:`（中等间距），连续空格可累加；文字模式保持普通空格。按 Esc 回到正文。
- 已有 `$$...$$` 草稿和导入片段仍可读取；旧独立公式按 Enter 后转为多行推导。界面不再提供单独的独立公式入口。

例如：

```latex
\begin{align}
a &= b \nonumber \\
  &= c
\end{align}
```

导出为内容片段，不添加 `documentclass` 或导言区。草稿标题是管理信息，不自动放入导出内容。

含手绘图片时，使用「更多 → 导出 LaTeX 与图片」下载 ZIP。压缩包包含 `draft.tex`、`images/` 中的 PNG，以及使用说明。将图片目录一并上传到 Overleaf，并保留文件名和目录结构；`draft.tex` 中已生成对应的 `\includegraphics` 和图注。单独复制 LaTeX 或仅导出 `.tex` 不会同时传输图片文件。

Overleaf 项目在导言区加载以下宏包，并按项目需要配置中文支持：

```latex
\usepackage{amsmath,amssymb}  % 多行推导 align、矩阵和物理符号
\usepackage{graphicx} % 手绘图片 includegraphics
```

## 数据保存

草稿自动保存到当前浏览器的 `localStorage`，没有云端同步。不同浏览器、地址或本地文件位置的存储可能不同；清理浏览器数据也可能清除草稿。换设备前请使用 JSON 备份。导入备份会追加恢复的草稿，保留现有内容。

草稿 JSON 备份包含文字、公式、手绘 PNG、图注和原始笔迹，恢复后可以继续编辑画图。符号收藏、自定义符号模板和快捷键配置使用独立的本地存储，**不包含在草稿 JSON 备份或 LaTeX ZIP 中**。

检测到另一窗口修改本地草稿时，此窗口会暂停保存并保留内存内容，可先导出备份，再选择重新载入本地版本或明确覆盖保存。这是本地冲突保护，不提供多窗口实时协作。

## 开发

Use Node.js 24 and pnpm 11.25.0. After installing dependencies, run `pnpm desktop:win` on Windows or `pnpm desktop:mac` on macOS. Each command launches the packaged app with a temporary profile, checks the editor and English examples, and writes the installer and SHA-256 checksum under `release/desktop/`.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
```

`pnpm build` 完成 TypeScript 检查与 Vite 生产构建，并生成 `release/MathDraft.html` 单文件原型。macOS 与 Windows 共用此编辑核心。开发预览中可打开以下页面运行交互测试。

- `/tests/math-workspace.html` 检查新建草稿、文字切换、章节和右侧源码输入，测试草稿仅保留在内存中。
- `/tests/command-candidates.html` 检查横排预览、按键选取和输入法组合事件。
- `/tests/drawing-math.html` 验证画板数学模板和 PNG、LaTeX、PDF 导出。

主要结构：

- `src/App.tsx`：草稿管理、界面、源码面板、导入导出。
- `src/editor/`：Tiptap 文档与 MathLive 数学节点。
- `src/components/SymbolLibrary.tsx`：符号库、搜索、收藏和自定义模板界面。
- `src/components/DrawingPad.tsx`：手绘画板、PNG 生成与笔迹编辑。
- `src/lib/latex.ts`：LaTeX 序列化、数学片段导入及环境转换。
- `src/lib/symbols.ts` 管理符号分类、搜索、收藏与自定义模板。物理条目见同目录的 `quantumSymbols.ts`、`fieldSymbols.ts`、`scatteringSymbols.ts` 和 `mathSymbols.ts`。
- `src/lib/exportBundle.ts`：LaTeX 内容片段与手绘 PNG 的 ZIP 打包。
- `src/lib/exportPdf.ts` 与 `src/lib/pdf*.ts` 负责 PDF 排版、公式渲染、字体嵌入与章节书签。
- `src/lib/storage.ts`：示例草稿、本地保存、JSON 备份校验。
- `src/lib/latex.test.ts`：中文混排、转义、定界符及源码保留测试。
- `src/lib/storage.test.ts`：存储冲突、恢复与写入失败保护测试。

## 原型边界

- 实时预览使用 MathLive 支持的数学命令，未接入真正的 TeX 编译器，不能保证任意宏包或自定义宏的显示。
- 源码输入会保留到文档中，未完成表达式可以继续修改；主动进行可视化编辑后，MathLive 会规范化数学源码。
- LaTeX 导入面向文字与公式片段。支持两级标题、`$`、`$$`、`align`、`align*` 和常见替代定界符。带星号或可选短标题的章节命令、完整导言区、列表和自定义宏不在支持范围内。
- 多行预览的编号用于草稿阅读；粘贴到 Overleaf 后由目标文档重新编号。
- 草稿和 JSON 备份会保存可编辑的文字框和公式源码。旧版的文字与公式标注也可以双击后继续混排。下载 PNG、导出 PDF 或导出 LaTeX 与图片时，图内文字和公式会合成到图片中。
- 本版本没有全局唤起快捷键，也不会直接连接你的 Overleaf 账户。

应用使用 React、Tiptap、MathLive、Lucide、fflate、@noble/ciphers 与 Electron，使用 Vite 构建。依赖与字体许可汇总在构建产物 `THIRD-PARTY-NOTICES.txt` 中。
