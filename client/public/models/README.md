# 3D 猫咪模型与实现方案

完整页面代码：`client/src/views/CatWorldView.vue`。
平滑模型、毛绒材质和动画：`client/src/three/cat.ts`。

## 公共模型加载

1. 优先请求 Grab3D 的 Cartoon Cat 高精度 GLB（800,000 三角面、4K 贴图、CC0）：
   `https://grab3d.com/dl/cartoon-cat/cartoon-cat.glb`。
   来源：<https://grab3d.com/models/animals/cartoon-cat/>。
   许可与资产说明：<https://grab3d.com/dl/cartoon-cat/LICENSE.txt>。
2. 高精度资源不可用时，请求 GitHub Pages CDN 上的 Toon Cat GLB：
   `https://sceneview.github.io/models/platforms/ToonCat.glb`。
   作者 Omabuarts Studio，CC BY 4.0。来源：
   <https://sketchfab.com/3d-models/toon-cat-free-b2bd1ee7858444bda366110a2d960386>。
   CDN 署名清单：<https://sceneview.github.io/credits.html>。
   页面在使用此模型时显示作者、原始来源、许可和修改说明。
3. 请求失败、超时或格式错误时，继续显示即时创建的平滑毛绒布偶。
   每次网络请求最多等待 8 秒，离开页面会中止加载。

2026-11-12 实测：Grab3D 文件是真实 GLB，但响应未包含
`Access-Control-Allow-Origin`，因此浏览器跨域请求会被阻止。
第二个 CDN 已核验返回真实 GLB 和 `Access-Control-Allow-Origin: *`。
这是明确的兼容回退，不能把第二个低面数模型宣传成高精度模型。
Grab3D 的高精度猫是静态网格，没有骨骼或动画；其呼吸、整体缩放和状态过渡可用，
逐部位眨眼、耳朵、尾巴和腿部动作需要带相应骨骼的模型。
云端 Toon Cat 自带眼睛、耳朵、尾巴、腿部骨骼和行走动画，支持这些动态细节。

想使用本地高精度模型时，将文件放到 `client/public/models/cat.glb`，
并把页面 `CONFIG.modelUrl` 改为 `/models/cat.glb`。
保留模型原始贴图；无需加入后端代理或新的 npm 依赖。

## 平滑 Q 版备用猫

球体顶点缩放形成大头、梨形小身体、鼓鼓的脸颊与圆耳朵，短胶囊组成四条短腿。
面部和耳朵都是头部的子节点；尾巴由六个圆润片段组成。
没有 `ConeGeometry`，也没有用锐利圆柱拼身体。

## 毛绒材质

- 程序生成周期性绒毛高度，再转换为法线贴图和粗糙度贴图。
  两张贴图使用 `NoColorSpace`、重复采样和 mipmap，避免把数据贴图当颜色处理。
- `MeshPhysicalMaterial` 使用高粗糙度、非金属表面、sheen 和自定义 Fresnel 轮廓光；
  云端模型保留原始颜色、法线与粗糙度贴图，不是纯色光滑材质。
- 备用猫每个毛发部位有六层实例化 shell fur：沿法线偏移，
  以 UV 固定的随机毛束逐层变细、透明裁剪，产生真实的细毛轮廓。
  每个部位的六层共享一次绘制，不复制六份普通 Mesh。
- 奶油白、浅可可、淡粉和柔和暖光，配合补光、边缘光与软阴影。

## 动画与交互

呼吸按纵向伸长、横向轻微收缩的挤压拉伸原则实现。
每 2.8～6.3 秒随机眨眼，闭眼持续约 0.24 秒；蜷睡时保持闭眼。
耳朵随机抖动，摸摸时也会触发。耳朵与六节尾巴采用弹簧力、阻尼和固定小步积分，
避免屏幕刷新率不同导致动画发散。

保留悬停和触摸爱心、三种姿势自动及手动切换、OrbitControls 旋转缩放。
“毛绒布偶”按钮可随时直接查看平滑备用模型。
切换外观会复位骨骼；离开页面会释放材质、纹理、几何体、骨骼、粒子、动画和事件。

## 狐狸参考

用户提供的 <https://skfb.ly/oWKNW> 对应 Logicgo Infotech 的 Cute Character Pack：
<https://sketchfab.com/3d-models/cute-character-pack-22dd2f2f778b47fe930a635565c0d4e0>。
其页面标注 Standard 授权，不是免费开源资产，因此仅作外观参考，不包含或重新分发它的模型。
当前实现不是该狐狸模型的逐像素复刻，也不是电影级真实毛发模拟。
