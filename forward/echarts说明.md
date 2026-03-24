# 小程序内使用 ECharts 做图表

> 文档用途：记录小程序图表能力接入路径（npm 方式优先）。  
> 维护说明：组件路径或构建方式变更时，需同步更新示例代码。

当前店铺详情页「服务韧性指数」为列表展示；若要做折线图/柱状图，可用微信小程序版 ECharts。

## 方式一：npm（推荐，不用手动下载）

1. 在 **forward** 目录下打开终端，执行：
   ```bash
   npm init -y
   npm install echarts-for-weixin
   ```
2. 微信开发者工具菜单：**工具 → 构建 npm**，构建完成后即可使用。
3. 在页面 json 中引用组件，例如：
   ```json
   "usingComponents": {
     "ec-canvas": "echarts-for-weixin/ec-canvas/ec-canvas"
   }
   ```
4. 在页面 wxml 里放 `<ec-canvas id="mychart" canvas-id="mychart"></ec-canvas>`，在 js 里用 `echarts-for-weixin` 的 API 初始化图表。

## 方式二：手动下载

1. 打开：https://github.com/ecomfe/echarts-for-weixin
2. 点击 **Code → Download ZIP**，解压。
3. 将解压后的 **ec-canvas** 目录复制到 forward 目录（或 forward/components）。
4. 在页面 json 的 `usingComponents` 里配置 `"ec-canvas": "/components/ec-canvas/ec-canvas"`（路径按你实际放置调整）。

官方示例与文档见：https://github.com/ecomfe/echarts-for-weixin
