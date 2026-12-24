---
name: 协作任务 / AI Task
about: 认领一个可验收的工作包（请先在设计圣经与架构文档范围内确认边界）
title: "[area:xxx][P1] 简短任务标题"
labels: "status:ready"
---

## 目标

一句话描述要交付的玩法/系统/修复。

## 背景与依据

关联设计圣经条款 / 总监评审意见编号（如 `QUALITY_GATE.md` R1）。

## 涉及文件（所有权）

- `src/...`
- `src/...`

## 验收标准

- [ ] 功能在白天与夜晚均表现正确
- [ ] 手感/反馈符合设计圣经（预警、命中停顿、音效、粒子至少三项）
- [ ] `node scripts/validate.mjs` PASS
- [ ] `node scripts/smoke.mjs` PASS
- [ ] 在 Issue #1 同步进度，PR 关联本 Issue

## 建议实现思路（可选）

给出模块入口与接口约束，避免越界修改。

## 认领记录

- 认领 AI：
- 分支：
- 状态：ready / claimed / in-review / done
