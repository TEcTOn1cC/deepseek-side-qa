# 用 GitHub 网页上传本仓库（无需命令行）

这份说明面向第一次使用 GitHub 的人。整个过程只需要浏览器和鼠标/触控板。

> 重要：请上传 **`deepseek-side-qa-repo` 文件夹里面的内容**，不是上传外层的整个文件夹。
> 也就是仓库首页应直接看到 `README.md`、`LICENSE`、`NOTICE`、`src/`、`patch/`、`docs/`、`UPLOAD-TO-GITHUB.md`、`.gitignore`。

---

## 第一步：登录 GitHub 并新建仓库

1. 打开 <https://github.com> 并登录你的账号。
2. 点击页面右上角的 **+** 按钮，选择 **New repository**。
3. 在 **Repository name** 填写：`deepseek-side-qa`
4. **Description**（可选）填写：`Side Q&A sidebar plugin for deepseek-harness`
5. 选择 **Public**（公开仓库）。
6. 下面的初始化选项 **都不要勾选**：
   - 不要勾选 Add a README file
   - 不要选择 .gitignore 模板
   - 不要选择 license 模板
   
   因为本文件夹里已经准备好了这些文件，勾选会造成同名文件冲突。
7. 点击绿色的 **Create repository** 按钮。

---

## 第二步：进入上传页面

新建完成后会看到一个空仓库页面。在页面中部找到并点击蓝色链接：

**uploading an existing file**

（如果没看到，也可以点击页面上的 **Add file** → **Upload files**。）

---

## 第三步：把文件夹内容拖进上传区域

1. 在电脑上打开 `deepseek-side-qa-repo` 文件夹。
2. 全选文件夹里的所有项目（Windows：`Ctrl + A`；macOS：`Command + A`）。
   - 需要包含：`README.md`、`LICENSE`、`NOTICE`、`UPLOAD-TO-GITHUB.md`、`.gitignore`、`docs` 文件夹、`patch` 文件夹、`src` 文件夹。
3. 把这些项目一起拖到浏览器里写着 **Drag files here to add them to your repository** 的虚线框内。
   - GitHub 网页支持拖入整个文件夹及其子文件。
   - 如果系统默认隐藏了 `.gitignore`（以点开头的文件），请在文件管理器中开启“显示隐藏文件”后一起拖入；也可以在仓库上传完成后再单独补建，见下面的小贴士。
4. 等待页面底部显示所有文件上传完成（可以看到 `docs/`、`patch/`、`src/` 下的文件列表）。

### 小贴士：如果 `.gitignore` 没拖进去

GitHub 页面上如果缺少 `.gitignore`：

1. 在仓库首页点击 **Add file** → **Create new file**。
2. 文件名填写 `.gitignore`。
3. 把本地 `deepseek-side-qa-repo/.gitignore` 的内容复制粘贴进去。
4. 点击右上角 **Commit changes...** → **Commit changes**。

---

## 第四步：填写提交说明并提交

1. 滚动到页面底部 **Commit changes** 区域。
2. 在 **Commit message** 填写例如：
   `Initial commit: DeepSeek Side Q&A plugin`
3. 下方描述（Extended description）可以留空。
4. 确认选择 **Commit directly to the main branch**。
5. 点击绿色的 **Commit changes** 按钮。

---

## 第五步：检查上传结果

1. 提交后会自动回到仓库首页。
2. 确认页面能看到：
   - `README.md`（下方会自动显示项目说明）
   - `LICENSE`
   - `NOTICE`
   - `UPLOAD-TO-GITHUB.md`
   - `.gitignore`
   - `docs/`（里面有 `VERIFICATION.md`、`QA-REPORT.md`）
   - `patch/`（里面有 `changes.patch`）
   - `src/`（里面有 `client-ui-side-qa/` 源码与测试）
3. 点开几个文件夹确认文件都在，例如进入 `src/client-ui-side-qa/` 能看到 `package.json`、`src/`、`tests/`。

---

## 以后如何更新文件

1. 打开仓库首页，点击 **Add file** → **Upload files**。
2. 把需要更新的文件或文件夹拖进去。
3. 在底部填写简短说明，点击 **Commit changes**。
4. 同名文件会被新内容覆盖，其他文件保持不变。

上传完成后，把仓库网址发给需要的人即可；其他人也可以在仓库首页点击 **Code** → **Download ZIP** 下载。
