# e6viewer

运行 `npm ci` 安装构建依赖，再用 `npm run build` 构建，然后将 `dist` 部署到支持 HTTPS 的静态站点。点页面右上角的站点名，或到「设置 → 浏览偏好」，可切换 e621 和 Floofgens。帖子、标签、评论和 Wiki 的读取请求直连所选站点。浏览记录、收藏和推荐偏好按站点保存在浏览器的 IndexedDB，标签规则也按站点保存。两个来源共用应用更新和媒体缓存容量设置。

构建会保留 `dist/releases` 中的版本。更新时先部署完整静态目录。浏览器读取 `release.json`，校验和缓存新版本，再由用户在设置页启用。Service Worker 缓存应用资源和媒体，可从帖子预览保存离线副本。

## 版本源码

构建需要 Node.js 和 Git。运行 `npm ci` 和 `npm run build`。每个版本同时生成源码 ZIP，包含可检出的源码与源码路径的 Git 历史。应用校验并在设备上保存源码后，可从「设置 → 应用更新」导出。

## 帖子标签主题索引

从同一批 e621 导出的标签、别名、蕴含关系和 Wiki 重建主题索引，再构建应用。应用更新会一并校验并缓存新索引。

```sh
python3 scripts/build-tag-themes.py --wiki wiki_pages.csv.gz --aliases tag_aliases.csv.gz \
  --implications tag_implications.csv.gz --tags tags.csv.gz --model-dir /path/to/minilm
npm run build
```

语义分类在构建时运行，需要安装 numpy、scipy、scikit-learn、onnxruntime 和 tokenizers。模型目录包含 Xenova/all-MiniLM-L6-v2 的 tokenizer.json，以及命名为 model.onnx 的量化 ONNX 权重。省略 --model-dir 可以单独生成基于 Wiki 和蕴涵关系的索引。手机端仅读取索引。

运行 `python3 scripts/evaluation/score.py src/post-tag-themes.json.gz --errors` 可查看每组标签的得分及错例。这些文件只用于评测。一个标签有多个可接受的分区时，同时报告至少一个分区正确、以及所有显示分区均正确的结果。没有归类计为错误。

评测保留了三帖样本和历次抽样。common-80 从使用次数最多的两千个通用标签中抽取。其余随机样本均从前五千个通用标签中均匀抽取，并排除前面用过的标签。common-100、validation-100、confirmation-200 和 final-200 的随机种子依次为 19013、72953、51347 和 91461。前几批样本用于分析误差。final-200 在复验时仅查看了汇总分数，未逐条检查其错例。标注由同一位评审完成。

encounters-200 从全部仍在使用的通用标签里排除前几批样本，按标签出现的帖子数加权、有放回地抽取 200 次，种子为 81504，抽样前按标签名排序。该组衡量浏览帖子时遇到的标签的正确率。重复抽到的标签按出现次数计分。

最后一轮使用种子 763381，从未参加上述评测的前五千个标签中均匀抽取 100 个（uniform-retest），再从其余全部在用通用标签中按出现次数有放回抽取 100 次（encounter-retest）。这一轮在分类器冻结后标注和打分。两种抽样口径单独报告。

## 公开版发布

在仓库的 Settings → Pages 中将发布来源设为 GitHub Actions。推送到 `main` 会构建并发布公开版，也可从 Actions → Publish e6viewer 手动运行。

GitHub Pages 上的应用从站点自己的子目录读取版本清单、更新分块和源码包。发布保留最新版本及上一公开版本的资源，新用户从最新版本进入，已安装的应用按原流程检查、校验并启用更新。
