---
title: 使用示例
description: 用 curl 请求一言语句接口，读取返回的正文和出处。
---

## 请求一言

将参数 `c` 设为 `f`，从网络分类中随机获取一条语句。

```bash frame="terminal"
curl 'https://v1.hitokoto.cn/?c=f'
```

## 读取响应

从 `hitokoto` 读取正文，从 `from` 读取出处。每次请求的结果可能不同，下面只展示部分字段。

```json title="响应示例" {2,3} collapse={4-6}
{
  "hitokoto": "用代码表达言语的魅力，用代码书写山河的壮丽。",
  "from": "一言开发者中心",
  "id": 7338,
  "type": "f",
  "uuid": "75a45fd4-4f2f-45eb-80cb-6f0a7bcdfaf2"
}
```
