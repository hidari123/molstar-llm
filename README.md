# Mol* LLM Controller

通过自然语言控制 Mol* (Molstar) 分子可视化控件的工程。

核心设计：**一个统一的 `exec_molstar_operation(spec)` tool**，将自然语言指令转化为 JSON spec，在前端执行 Mol* 操作。不需要为每种操作（变色、隐藏、高亮等）创建独立 tool。

---

## 目录

- [可行性调研](#可行性调研)
- [方案整理](#方案整理)
- [设计思路](#设计思路)
- [API 依据](#api-依据)
- [快速开始](#快速开始)
- [架构](#架构)
- [Spec 格式](#spec-格式)
- [支持的操作](#支持的操作)
- [选择语法](#选择语法)
- [颜色格式](#颜色格式)
- [项目结构](#项目结构)
- [配置](#配置)
- [扩展新操作](#扩展新操作)

---

## 可行性调研

### 问题

Mol* 涉及多种操作：改变链的颜色、改变 residue 的颜色、删除/隐藏某个分子、切换表示类型、相机控制、测量等。如果每种操作包装成独立 tool（`highlight_chain`、`highlight_residue`、`remove_chain` 等），tool 数量会爆炸式增长，LLM 的 tool 选择准确率会下降，扩展性也差。

### 调研结论

1. **Mol* 有统一的操作接口吗？**

   Mol* 没有一个单一的 "执行任意操作" 接口，但它提供了分层 API：

   - **PluginContext** — 全局插件上下文，管理状态、组件、相机等
   - **Structure Component Manager** — 按选择器（selection query）创建/修改/删除组件
   - **Structure Representation Params** — 修改表示类型和颜色主题
   - **Helpers 系列** — `setStructureOverpaint`、`setStructureTransparency`、`setStructureClipping` 等函数，接收 loci（原子位置引用）作为参数
   - **MolScript Expression** — 统一的选择表达式系统，可以描述任意原子选择

   关键发现：**Mol* 的操作接口本质上是 `(selection, action, params)` 三元组**。selection 由 MolScript Expression 或 Script 描述，action 是具体的操作类型，params 是操作参数。这意味着我们可以在 spec 中统一描述任意操作，只需在前端将 spec 转译为对应的 Mol* API 调用。

2. **LLM 能生成正确的 spec 吗？**

   可以。通过 system prompt 详细描述 spec 格式和可用 action，LLM（如 GLM-5.2）能稳定生成 JSON spec。由于 spec 是结构化的 JSON，比自由文本更可控，LLM 的 function calling 能力天然适合这种场景。

3. **性能影响？**

   操作在前端浏览器执行，Mol* 实例运行在浏览器中。后端只负责调用 LLM 生成 spec，不参与 Mol* 操作。因此性能瓶颈只在 LLM 推理速度，Mol* 操作本身是毫秒级的。

### 结论

**可行。** 用一个统一的 `exec_molstar_operation(spec)` tool，spec 是 JSON 格式的操作描述，前端有一个 controller 将 spec 转译为 Mol* API 调用。这比包装几十个独立 tool 更可扩展、更可维护。

---

## 方案整理

### 整体流程

```
用户输入自然语言
      │
      ▼
┌──────────────────┐
│  Express 后端     │  POST /api/chat
│  (localhost:4067) │
│                   │
│  调用 LLM (GLM-5.2)│
│  LLM 生成 spec    │
│  返回 tool calls   │
└────────┬──────────┘
         │ 返回 toolCalls + messages
         ▼
┌──────────────────┐
│  React 前端       │  localhost:5173
│                   │
│  浏览器执行 tool:  │
│  exec_molstar_    │
│  operation(spec)  │
│         │         │
│         ▼         │
│  MolStarController│
│  → Mol* Plugin API │
└────────┬──────────┘
         │ 返回执行结果
         ▼
┌──────────────────┐
│  Express 后端     │  把结果发回 LLM
│  LLM 生成回复     │  进行下一轮或返回文本
└──────────────────┘
```

### 关键设计决策

1. **LLM 不直接执行操作** — 后端返回 tool calls 给浏览器，浏览器在本地执行（因为 Mol* 实例在浏览器中）
2. **统一 spec 格式** — 所有操作通过一个 JSON spec 传递，不需要多个 tool
3. **增量操作** — 每次只改变需要的部分，不重建整个场景
4. **多轮对话** — LLM 可以先调用 `get_molstar_state` 了解当前状态，再决定执行什么操作

### Tool 定义

只定义三个 tool：

| Tool | 用途 |
|------|------|
| `exec_molstar_operation(spec)` | 执行任意 Mol* 操作，spec 是 JSON 对象 |
| `get_molstar_state()` | 查询当前 Mol* 状态（结构、组件、表示、相机） |
| `screenshot_molstar()` | 截图，返回 base64 PNG |

---

## 设计思路

### 分层架构

```
┌─────────────────────────────────────────┐
│  LLM Layer (后端)                        │
│  - prompt.ts: system prompt + spec 文档   │
│  - tool-def.ts: tool 定义                 │
│  - client.ts: OpenAI 兼容 API 调用         │
└──────────────────┬──────────────────────┘
                   │ JSON spec
┌──────────────────▼──────────────────────┐
│  Controller Layer (前端)                  │
│  - molstar-controller.ts: spec 分发       │
│  - 解析 spec → 调用对应 command handler   │
└──────────────────┬──────────────────────┘
                   │ Mol* API 调用
┌──────────────────▼──────────────────────┐
│  Command Layer (前端)                     │
│  - color.ts: 上色 / 清除上色              │
│  - visibility.ts: 隐藏 / 显示             │
│  - representation.ts: 切换表示 / 颜色主题  │
│  - transparency.ts: 透明度                │
│  - clipping.ts: 裁剪                      │
│  - remove.ts: 删除组件                    │
│  - camera.ts: 相机控制                    │
│  - canvas.ts: 画布设置                    │
│  - structure.ts: 结构加载                 │
│  - measurement.ts: 测量                   │
│  - label.ts: 标签                         │
│  - animation.ts: 动画                     │
└──────────────────┬──────────────────────┘
                   │ MolScript Expression
┌──────────────────▼──────────────────────┐
│  Selector Layer (前端)                    │
│  - selectors.ts: 选择字符串 → Expression   │
│  - color-utils.ts: 颜色解析               │
│  - helpers.ts: 组件查找 / SelectionQuery   │
└──────────────────┬──────────────────────┘
                   │
┌──────────────────▼──────────────────────┐
│  Mol* Plugin API                          │
│  PluginContext / Managers / Helpers       │
└─────────────────────────────────────────┘
```

### Selection 系统设计

Mol* 使用 MolScript Expression 描述原子选择。本系统支持两种选择格式：

**简写字符串**（LLM 友好）：
```
"chain A"                    → chain-test: auth_asym_id = "A"
"chain A and residue 50-100" → chain-test + residue-test (inRange)
"water"                      → entity-test: entitySubtype = "water"
"resname ALA"                → residue-test: label_comp_id = "ALA"
```

**JSON 格式**（精确控制）：
```json
{"auth_asym_id": "A", "beg_auth_seq_id": 50, "end_auth_seq_id": 100}
```

简写字符串在 `selectors.ts` 的 `parseShorthand()` 中被解析为 MolScript Expression，然后通过 `Script.getStructureSelection()` 转为 `StructureElement.Loci`，最终传给 Mol* helper 函数。

### 组件匹配策略

Mol* 的组件（Component）是按预设选择器创建的（polymer、ligand、water 等），不是按链分的。当用户说"把 A 链显示成球棍模型"时，需要：

1. **预设选择**（water/ligand/polymer 等）→ 按组件 label/type 过滤，只操作匹配的组件
2. **链/残基选择**（chain A / chain A and residue 50）→ 通过 `plugin.managers.structure.component.add()` 创建新的组件，指定选择查询和表示类型

---

## API 依据

本项目使用的所有 Mol* API 均来自 Mol* 官方源码及其 TypeScript 类型定义。

### Mol* 版本

- **npm 包**: `molstar@5.11.0`
- **GitHub**: [https://github.com/molstar/molstar](https://github.com/molstar/molstar)
- **论文**: Sehnal et al., *Mol* Viewer: modern web app for 3D visualization and analysis of large biomolecular structures*, Nucleic Acids Research, 2021. [DOI: 10.1093/nar/gkab314](https://doi.org/10.1093/nar/gkab314)

### 使用的 Mol* 模块及来源

| 模块路径 | 用途 | 官方源码位置 |
|---------|------|-------------|
| `molstar/lib/mol-plugin/context` | `PluginContext` — 全局插件上下文 | `src/mol-plugin/context.ts` |
| `molstar/lib/mol-plugin/config` | `PluginConfig` — 插件配置项 | `src/mol-plugin/config.ts` |
| `molstar/lib/mol-plugin/spec` | `DefaultPluginSpec` — 默认插件规格 | `src/mol-plugin/spec.ts` |
| `molstar/lib/mol-plugin-state/formats/trajectory` | `MmcifProvider`, `PdbProvider` — 格式提供者 | `src/mol-plugin-state/formats/trajectory.ts` |
| `molstar/lib/mol-script/script` | `Script` — MolScript 查询脚本 | `src/mol-script/script.ts` |
| `molstar/lib/mol-script/language/builder` | `MolScriptBuilder` — 表达式构建器 | `src/mol-script/language/builder.ts` |
| `molstar/lib/mol-model/structure` | `Structure`, `StructureElement`, `StructureSelection` | `src/mol-model/structure/` |
| `molstar/lib/mol-model/loci` | `EmptyLoci`, `isEmptyLoci` | `src/mol-model/loci.ts` |
| `molstar/lib/mol-util/color/color` | `Color` — 颜色类型 (branded number) | `src/mol-util/color/color.ts` |
| `molstar/lib/mol-util/color/names` | `ColorNames` — 命名颜色表 | `src/mol-util/color/names.ts` |
| `molstar/lib/mol-util/assets` | `Asset` — 资源引用 (URL/File) | `src/mol-util/assets.ts` |

### 使用的 Helper 函数及来源

| Helper 函数 | 文件 | 用途 |
|------------|------|------|
| `setStructureOverpaint` | `mol-plugin-state/helpers/structure-overpaint` | 给结构上色 |
| `clearStructureOverpaint` | 同上 | 清除上色 |
| `setStructureTransparency` | `mol-plugin-state/helpers/structure-transparency` | 设置透明度 |
| `clearStructureTransparency` | 同上 | 清除透明度 |
| `setStructureClipping` | `mol-plugin-state/helpers/structure-clipping` | 设置裁剪 |
| `createStructureRepresentationParams` | `mol-plugin-state/helpers/structure-representation-params` | 创建表示参数 |
| `StructureSelectionQuery` | `mol-plugin-state/helpers/structure-selection-query` | 选择查询对象 |
| `StructureQueryHelper` | `mol-plugin-state/helpers/structure-query` | 查询辅助 |

### 使用的 Manager API 及来源

| Manager | 路径 | 用途 |
|---------|------|------|
| `plugin.managers.structure.hierarchy` | `mol-plugin-state/manager/structure/hierarchy` | 结构层级管理 |
| `plugin.managers.structure.component` | `mol-plugin-state/manager/structure/component` | 组件管理（add/applyPreset） |
| `plugin.managers.structure.measurement` | `mol-plugin-state/manager/structure/measurement` | 测量管理（距离/角度/二面角/标签） |
| `plugin.managers.structure.focus` | 同上 | 焦点管理 |
| `plugin.managers.camera` | `mol-plugin/manager/camera` | 相机管理 |
| `plugin.helpers.viewportScreenshot` | `mol-plugin/util/viewport-screenshot` | 截图 |
| `plugin.builders.data.download` | `mol-plugin-state/builder/structure` | 数据下载 |
| `plugin.builders.structure.parseTrajectory` | 同上 | 解析轨迹 |
| `plugin.builders.structure.hierarchy.applyPreset` | 同上 | 应用预设 |
| `plugin.builders.structure.tryCreateComponentFromSelection` | 同上 | 从选择创建组件 |

### 使用的 State API 及来源

| API | 文件 | 用途 |
|-----|------|------|
| `plugin.state.data.build()` | `mol-state` | 状态树构建器 |
| `setSubtreeVisibility` | `mol-plugin/behavior/static/state` | 设置子树可见性 |
| `StateSelection.Generators` | `mol-state` | 状态树选择器 |

### 使用的 Transform 及来源

| Transform | 文件 | 用途 |
|-----------|------|------|
| `StateTransforms.Representation.StructureSelectionsLabel3D` | `mol-plugin-state/transforms` | 标签表示 |
| `StateTransforms.Representation.StructureSelectionsDistance3D` | 同上 | 距离测量表示 |
| `StateTransforms.Representation.SpinStructureRepresentation3D` | 同上 | 旋转动画 |
| `StateTransforms.Representation.ExplodeStructureRepresentation3D` | 同上 | 爆炸视图 |
| `ModelFromTrajectory` | 同上 | 轨迹帧 |

### 验证方式

所有 API 路径和类型均通过 TypeScript 编译器 (`tsc --noEmit`) 验证，对照 `node_modules/molstar/lib/**/*.d.ts` 类型定义文件确认。

---

## 快速开始

```bash
# 安装依赖
npm install

# 启动前后端（同时）
npm run dev

# 或分别启动
npm run dev:frontend   # 前端 http://localhost:5173
npm run dev:backend    # 后端 http://localhost:4067
```

打开浏览器访问 `http://localhost:5173`，Mol* 会自动初始化。

### 使用方式

#### 1. 通过 LLM 对话

在右侧聊天框输入自然语言：

```
加载 1cbs
把蛋白显示成蓝色 cartoon
把A链显示成红色，B链显示成绿色
隐藏水分子
把配体显示为橙色球棍模型
高亮A链残基50-60为黄色
聚焦A链残基50
测量A链残基50和残基60之间的距离
把背景设为黑色
当前Mol*的状态是什么
```

#### 2. 上传本地结构文件

点击 **"Upload CIF/PDB"** 按钮，支持格式：
- `.cif` / `.mmcif` — mmCIF 格式
- `.pdb` — PDB 格式
- `.bcif` — Binary CIF
- `.gro` / `.mol2` / `.sdf` — 其他格式

#### 3. 快捷按钮

- **Load 1CBS** — 加载 PDB 1CBS 结构
- **Color Chain A Red** — 把 A 链涂红
- **Get State** — 查看当前状态 JSON
- **Screenshot** — 截图（在新标签页打开）

---

## 架构

```
molstar-llm/
├── src/
│   ├── shared/
│   │   └── types.ts                  # 共享类型定义
│   ├── backend/
│   │   ├── server.ts                 # Express 服务器 + LLM 对话入口
│   │   ├── config.ts                 # LLM 配置
│   │   ├── vite-plugin.ts            # Vite 插件
│   │   ├── routes/
│   │   │   ├── exec.ts               # POST /api/exec
│   │   │   ├── state.ts              # GET /api/state
│   │   │   └── screenshot.ts         # GET /api/screenshot
│   │   └── llm/
│   │       ├── client.ts             # LLM API 客户端 (OpenAI 兼容)
│   │       ├── prompt.ts             # System prompt — spec 格式文档
│   │       └── tool-def.ts           # Tool 定义 (3 个 tool)
│   └── frontend/
│       ├── App.tsx                   # React 主组件
│       ├── main.tsx                  # 入口
│       ├── molstar-controller.ts     # 核心：spec → Mol* API 桥接
│       ├── selectors.ts              # 选择器解析（简写 → MolScript Expression）
│       ├── color-utils.ts            # 颜色解析
│       ├── state-query.ts            # 状态序列化
│       ├── screenshot.ts             # 截图
│       └── commands/
│           ├── helpers.ts            # 组件查找 / SelectionQuery 构建
│           ├── color.ts              # color / clear_color
│           ├── representation.ts     # set_representation / set_color_theme
│           ├── visibility.ts         # hide / show
│           ├── transparency.ts       # set_transparency / clear_transparency
│           ├── clipping.ts           # set_clipping / clear_clipping
│           ├── remove.ts             # remove
│           ├── camera.ts             # focus / camera / reset_camera / auto_rotate
│           ├── canvas.ts             # set_background
│           ├── structure.ts          # load_structure / apply_preset
│           ├── measurement.ts        # 测量距离/角度/二面角
│           ├── label.ts              # 添加/移除标签
│           └── animation.ts          # spin / explode / set_trajectory_frame
├── package.json
├── vite.config.ts
└── tsconfig.json
```

---

## Spec 格式

### 命令格式（增量操作）

```json
{
  "operations": [
    {"action": "color", "selection": "chain A", "color": "red"},
    {"action": "hide", "selection": "water"},
    {"action": "focus", "selection": "chain A and residue 50"}
  ]
}
```

`operations` 数组可以包含多个操作，按顺序执行。

### MVS 格式（全量场景）

```json
{
  "root": {
    "kind": "root",
    "children": [
      {"kind": "download", "params": {"url": "..."}, "children": [...]}
    ]
  }
}
```

---

## 支持的操作

### 颜色

| Action | 参数 | 说明 |
|--------|------|------|
| `color` | selection, color | 给选中区域上色 |
| `clear_color` | selection | 清除上色 |

### 表示

| Action | 参数 | 说明 |
|--------|------|------|
| `set_representation` | selection, type | 切换表示类型 |
| `set_color_theme` | selection, theme | 切换颜色主题 |

**表示类型** (`type`)：
`cartoon`, `ball-and-stick`, `spacefill`, `molecular-surface`, `gaussian-surface`, `line`, `backbone`, `carbohydrate`, `putty`

**颜色主题** (`theme`)：
`uniform`, `chain-id`, `element-symbol`, `residue-name`, `hydrophobicity`, `bfactor`, `sequence-id`, `operator-name`

### 可见性

| Action | 参数 | 说明 |
|--------|------|------|
| `hide` | selection | 隐藏（设为全透明） |
| `show` | selection | 显示（清除透明） |
| `remove` | selection | 删除组件 |

### 透明度

| Action | 参数 | 说明 |
|--------|------|------|
| `set_transparency` | selection, value (0-1) | 设置透明度 |
| `clear_transparency` | selection | 清除透明度 |

### 裁剪

| Action | 参数 | 说明 |
|--------|------|------|
| `set_clipping` | selection, clip_type, ... | 裁剪 (plane/sphere/box) |
| `clear_clipping` | selection | 清除裁剪 |

### 相机

| Action | 参数 | 说明 |
|--------|------|------|
| `focus` | selection, radius? | 聚焦到选择区域 |
| `camera` | position, target, up | 设置相机位置 |
| `reset_camera` | — | 重置相机 |
| `auto_rotate` | enable | 自动旋转 |

### 画布

| Action | 参数 | 说明 |
|--------|------|------|
| `set_background` | color | 设置背景色 |

### 结构加载

| Action | 参数 | 说明 |
|--------|------|------|
| `load_structure` | source, preset | 加载结构 |
| `apply_preset` | preset | 对当前结构应用预设 |

**source 格式**：
```json
{"type": "pdb", "id": "1cbs", "provider": "pdbe"}
{"type": "alphafold", "id": "Q8W3K0"}
{"type": "swissmodel", "id": "P12345"}
{"type": "url", "url": "https://example.com/structure.cif", "format": "mmcif"}
```

**preset 选项**：
`auto`, `polymer-and-ligand`, `protein-and-nucleic`, `atomic-detail`, `coarse-surface`, `empty`

### 测量

| Action | 参数 | 说明 |
|--------|------|------|
| `measure_distance` | selection, selection2 | 测量距离 |
| `measure_angle` | selection×3 | 测量角度 |
| `measure_dihedral` | selection×4 | 测量二面角 |
| `clear_measurements` | — | 清除所有测量 |

### 标签

| Action | 参数 | 说明 |
|--------|------|------|
| `add_label` | selection, text, size?, color? | 添加标签 |
| `remove_label` | — | 移除标签 |

### 动画

| Action | 参数 | 说明 |
|--------|------|------|
| `spin` | enable | 旋转动画 |
| `explode` | value (0-1) | 爆炸视图 |
| `set_trajectory_frame` | frame_index | 设置轨迹帧 |

### 状态查询

| Tool | 说明 |
|------|------|
| `get_molstar_state` | 查询当前结构、组件、表示、相机等状态 |
| `screenshot_molstar` | 截图，返回 base64 PNG |

---

## 选择语法

### 简写格式（推荐）

```
all                      所有原子
polymer                  所有聚合物
protein                  所有蛋白
ligand                   所有配体
water                    所有水分子
ion                      所有离子
chain A                  A 链 (auth_asym_id)
chain A and residue 50   A 链 50 号残基
chain A and residue 50-100   A 链 50-100 号残基
resname ALA              丙氨酸残基
element C                碳原子
```

### JSON 格式

```json
{"auth_asym_id": "A"}                                        // A 链
{"auth_asym_id": "A", "auth_seq_id": 50}                     // A 链 50 号残基
{"auth_asym_id": "A", "beg_auth_seq_id": 50, "end_auth_seq_id": 100}  // 残基范围
{"label_comp_id": "ALA"}                                     // 丙氨酸
{"type_symbol": "C"}                                         // 碳原子
{"selector": "polymer"}                                      // 所有聚合物
```

---

## 颜色格式

- **命名**：`red`, `blue`, `green`, `yellow`, `orange`, `purple`, `cyan`, `magenta`, `white`, `black`, `gray`, `pink`, `gold`, `silver`, `navy`, `teal`, `lime`, `coral`, `salmon`, `crimson`, `indigo`, `violet`, `turquoise`, `skyblue`
- **Hex**：`#FF0000` (红), `#00FF00` (绿), `#0000FF` (蓝), `#87CEEB` (天蓝)

---

## 配置

### LLM 配置 (`src/backend/config.ts`)

```typescript
export const CONFIG = {
  LLM_BASE_URL: 'http://your-llm-server/v1',  // OpenAI 兼容 API
  LLM_MODEL: 'glm-5.2',
  LLM_API_KEY: '***',
  PORT: 4067,
  FRONTEND_PORT: 5173,
};
```

LLM 需要支持 function calling (tool use)，兼容 OpenAI API 格式。

---

## 扩展新操作

1. 在 `src/frontend/commands/` 创建 handler：

```typescript
// src/frontend/commands/my-action.ts
import type { PluginContext } from 'molstar/lib/mol-plugin/context';
import type { Operation, OperationResult } from '../../shared/types';

export async function handleMyAction(plugin: PluginContext, op: Operation): Promise<OperationResult> {
  // 实现 Mol* API 调用
  return { action: 'my_action', success: true };
}
```

2. 在 `molstar-controller.ts` 注册：

```typescript
case 'my_action': return await handleMyAction(this.plugin, op);
```

3. 在 `prompt.ts` 的 system prompt 中添加操作说明

4. 不需要修改 tool 定义 — `exec_molstar_operation` 已经是通用的
