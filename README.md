# Mol* LLM Controller

通过自然语言控制 Mol* (Molstar) 分子可视化控件的工程。

核心设计：**一个统一的 `exec_molstar_operation(spec)` tool**，将自然语言指令转化为 JSON spec，在前端执行 Mol* 操作。不需要为每种操作（变色、隐藏、高亮等）创建独立 tool。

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

## 架构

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

- **LLM 不直接执行操作**：后端返回 tool calls 给浏览器，浏览器在本地执行（因为 Mol* 实例在浏览器中）
- **统一 spec 格式**：所有操作通过一个 JSON spec 传递，不需要多个 tool
- **增量操作**：每次只改变需要的部分，不重建整个场景

## 使用方式

### 1. 通过 LLM 对话

在右侧聊天框输入自然语言：

```
把蛋白显示成蓝色 cartoon
把A链显示成红色，B链显示成绿色
隐藏水分子
把配体显示为橙色球棍模型
高亮A链残基50-60为黄色
把蛋白显示为紫色 surface
聚焦A链残基50
把背景设为黑色
测量A链残基50和残基60之间的距离
当前Mol*的状态是什么
```

### 2. 上传本地结构文件

点击 **"Upload CIF/PDB"** 按钮，支持格式：
- `.cif` / `.mmcif` — mmCIF 格式
- `.pdb` — PDB 格式
- `.bcif` — Binary CIF
- `.gro` / `.mol2` / `.sdf` — 其他格式

上传后可直接用自然语言操作。

### 3. 快捷按钮

- **Load 1CBS** — 加载 PDB 1CBS 结构
- **Color Chain A Red** — 把 A 链涂红
- **Get State** — 查看当前状态 JSON
- **Screenshot** — 截图（在新标签页打开）
- **Upload CIF/PDB** — 上传本地结构文件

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
- `cartoon` — 卡通（二级结构）
- `ball-and-stick` — 球棍模型
- `spacefill` — 空间填充
- `molecular-surface` — 分子表面
- `gaussian-surface` — 高斯表面
- `line` — 线框
- `backbone` — 骨架
- `carbohydrate` — 碳水化合物
- `putty` — B-factor 管状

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
// PDB
{"type": "pdb", "id": "1cbs", "provider": "pdbe"}
// provider: pdbe (默认), rcsb, pdbj

// AlphaFold
{"type": "alphafold", "id": "Q8W3K0"}

// SwissModel
{"type": "swissmodel", "id": "P12345"}

// URL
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

## 颜色格式

- **命名**：`red`, `blue`, `green`, `yellow`, `orange`, `purple`, `cyan`, `magenta`, `white`, `black`, `gray`, `pink`, `gold`, `silver`, `navy`, `teal`, `lime`, `coral`, `salmon`, `crimson`, `indigo`, `violet`, `turquoise`, `skyblue`
- **Hex**：`#FF0000` (红), `#00FF00` (绿), `#0000FF` (蓝), `#87CEEB` (天蓝)

## 项目结构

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
│   │       ├── client.ts             # LLM API 客户端
│   │       ├── prompt.ts             # System prompt
│   │       └── tool-def.ts           # Tool 定义
│   └── frontend/
│       ├── App.tsx                   # React 主组件
│       ├── main.tsx                  # 入口
│       ├── molstar-controller.ts     # 核心：spec → Mol* API 桥接
│       ├── selectors.ts              # 选择器解析（简写 → MolScript Expression）
│       ├── color-utils.ts            # 颜色解析
│       ├── state-query.ts            # 状态序列化
│       ├── screenshot.ts             # 截图
│       └── commands/
│           ├── helpers.ts            # 获取组件/结构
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

## 配置

### LLM 配置 (`src/backend/config.ts`)

```typescript
export const CONFIG = {
  LLM_BASE_URL: 'http://your-llm-server/v1',  // OpenAI 兼容 API
  LLM_MODEL: 'glm-5.2',
  LLM_API_KEY: 'your-api-key',
  PORT: 4067,
  FRONTEND_PORT: 5173,
};
```

LLM 需要支持 function calling (tool use)，兼容 OpenAI API 格式。

### 添加新的操作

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
