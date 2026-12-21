const fs = require('node:fs/promises');
const path = require('node:path');
const { questModel } = require('./core');
const { downloadPinned } = require('./pinned-download');
const { runLogged } = require('./run-logged');
const { sevenZipPath, runSevenZip } = require('./archive-conversion');

// The v0.9.5-setup.2 APK declares Quest 2, 3 and 3S, but its Windows manager only selects
// "Quest 3". Rebuild the MIT-licensed manager in the disposable kit. Keep the
// original APK sources, signing, data validation, saves and deployment workflow.
async function prepareQuestManager({ kit, serial, model, rawModel = model, staging, root, onLog }) {
  if (!/^[A-Za-z0-9._:-]+$/.test(serial || '') || !model || questModel(rawModel) !== model) throw new Error('Invalid Quest serial or model');
  const manager = path.join(kit, 'tools', 'manager');
  await validateManagerResources(manager);
  const sourcePath = path.join(manager, 'Execution.cs');
  const source = await fs.readFile(sourcePath, 'utf8');
  const check = 'model.Output.Trim().Equals("Quest 3", StringComparison.OrdinalIgnoreCase)';
  if (source.split(check).length !== 2) throw new Error('Unrecognized Liberty City manager device check. No changes were made to your Quest.');
  const target = `id == "${serial}" && model.Output.Trim().Equals("${rawModel}", StringComparison.OrdinalIgnoreCase)`;
  await fs.writeFile(sourcePath, source.replace(check, target));

  onLog(`Experimental ${model} install. Preparing the creator’s manager for the selected headset.`);
  const archive = await downloadPinned({
    name: 'Microsoft .NET SDK 10.0.405 for the Quest manager',
    url: 'https://builds.dotnet.microsoft.com/dotnet/Sdk/10.0.405/dotnet-sdk-10.0.405-win-x64.zip',
    sha256: 'd88229e853e254122027af63a802d62bbc70e3e83779b1a7adfebb00def9c794',
    destination: path.join(root, 'dotnet-sdk-10.0.405-win-x64.zip'), maxBytes: 400 * 1024 * 1024, log: onLog,
  });
  const sdk = path.join(staging, 'sdk');
  await runSevenZip(await sevenZipPath(), ['x', '-y', '-bso0', '-bsp0', '-o' + sdk, archive]);

  // Build offline using the exact runtime dependencies and resources shipped in Setup.
  const build = path.join(kit, 'vr4all-headset');
  await fs.mkdir(build);
  await fs.writeFile(path.join(build, 'NuGet.Config'), '<configuration><packageSources><clear /></packageSources></configuration>');
  await fs.writeFile(path.join(build, 'LibertyManager.csproj'), managerProject);
  onLog('Compiling the temporary Quest manager...');
  const result = await runLogged(path.join(sdk, 'dotnet.exe'), ['build', 'LibertyManager.csproj', '--configuration', 'Release',
    '--disable-build-servers', '--configfile', 'NuGet.Config', '--output', 'out', '--nologo', '-p:ImportDirectoryBuildProps=false',
    '-p:ImportDirectoryBuildTargets=false', '-p:NuGetAudit=false'], {
    cwd: build, timeoutMs: 5 * 60 * 1000, onLine: onLog,
    env: { ...process.env, DOTNET_ROOT: sdk, DOTNET_CLI_HOME: build, DOTNET_ADD_GLOBAL_TOOLS_TO_PATH: '0', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' },
  });
  if (result.code !== 0) throw new Error('Could not compile the Quest manager. ' + result.tail.slice(-8).join(' | '));
  await fs.copyFile(path.join(build, 'out', 'LibertyManager.dll'), path.join(kit, 'Setup', 'LibertyManager.dll'));
}

async function validateManagerResources(manager) {
  const tools = await fs.lstat(path.join(manager, 'EmbeddedTools.resx')).catch(() => null);
  if (!tools?.isFile() || !tools.size) throw new Error('The Liberty City VR kit is missing EmbeddedTools.resx. Retry with the complete official setup kit.');
}

// SDK default resource discovery only covers the project directory. The original
// manager source is linked from outside it, and AuxiliaryTools loads this exact name.
const managerProject = `<Project Sdk="Microsoft.NET.Sdk">
    <PropertyGroup>
      <TargetFramework>net10.0</TargetFramework>
      <OutputType>Exe</OutputType>
      <ImplicitUsings>enable</ImplicitUsings>
      <Nullable>enable</Nullable>
    </PropertyGroup>
    <ItemGroup>
      <Compile Include="../tools/manager/*.cs" />
      <EmbeddedResource Include="../tools/manager/EmbeddedTools.resx" LogicalName="LibertyManager.EmbeddedTools.resources" />
      <Reference Include="Terminal.Gui" HintPath="../Setup/Terminal.Gui.dll" />
      <Reference Include="../Setup/*IO.Abstractions*.dll;../Setup/Testably.*.dll;../Setup/Microsoft.Extensions.*.dll" />
      <EmbeddedResource Include="../tools/modelsets/xbox-disc.json" Link="xbox-disc.json" />
      <EmbeddedResource Include="../tools/vehicle-editor/device_bridge.py" LogicalName="LibertyManager.VehicleBridge.py" />
    </ItemGroup>
  </Project>`;

module.exports = { prepareQuestManager, managerProject };
