# Local shared-package build race

The API's 18:36:45 missing-file error coincided with the file-storage SDK's
18:36:46 emitted files. The file-storage service build rebuilt the linked SDK
using a build script that first removed dist. Running consumers could restart
before the compiler restored their runtime entry and type declarations.

Normal builds now compile in place across the seven shared packages that used
to clean first. Explicit clean remains available; prepublishOnly cleans before
building and testing. No package version or publication was changed.

All nine shared-package builds passed. A complete file-storage service rebuild
ran while the platform API's Node 22 loader repeatedly reloaded the SDK and
checked its JavaScript/type entries: 186 samples, zero failures. The API's
TypeScript build check passed without emitting/deleting the running app's dist.
The file-storage grant tests passed (3/3). Ninetails loaded all five shared
dependencies successfully under Node 24, including its ESM workspace package.

EEVEE's version files now select Node 24, matching the documented full stack.
This does not change the Node version in an already open terminal. No existing
service was terminated. Restart the API's watch command after the earlier
failed compilation. No commits, Git pushes, package publishing or deployment.
