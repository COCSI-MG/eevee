import com.sun.source.tree.ClassTree;
import com.sun.source.tree.CompilationUnitTree;
import com.sun.source.tree.Tree;
import com.sun.source.util.JavacTask;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.lang.model.element.Modifier;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.SimpleJavaFileObject;
import javax.tools.ToolProvider;

/** Compile source and trusted template units, retaining Java's real type names. */
public class EeveeCompile {
    public static void main(String[] args) throws Exception {
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        try (var manager = compiler.getStandardFileManager(null, null, null)) {
            var units = new ArrayList<JavaFileObject>();
            var selectors = new ArrayList<String>();
            try (var paths = Files.walk(Path.of(args[0]))) {
                paths.filter(p -> p.toString().endsWith(".java")).sorted().forEach(p ->
                    manager.getJavaFileObjects(p).forEach(units::add));
            }
            if (args[1].equals("test")) {
                try (var paths = Files.walk(Path.of(args[2]))) {
                    var tests = paths.filter(p -> p.toString().endsWith(".java")).sorted().toList();
                    for (Path path : tests) {
                        var input = manager.getJavaFileObjects(path);
                        JavacTask parser = (JavacTask) compiler.getTask(null, manager, null,
                            List.of("-proc:none"), null, input);
                        for (CompilationUnitTree tree : parser.parse()) {
                            var types = tree.getTypeDecls().stream()
                                .filter(t -> t instanceof ClassTree).map(t -> (ClassTree)t).toList();
                            if (types.isEmpty()) throw new IllegalArgumentException("Template has no Java type: " + path);
                            var primary = types.stream().filter(t -> t.getModifiers().getFlags()
                                .contains(Modifier.PUBLIC)).findFirst().orElse(types.get(0));
                            String pkg = tree.getPackageName() == null ? "" : tree.getPackageName() + ".";
                            for (var type : types) {
                                if (type.getKind() == Tree.Kind.CLASS || type.getKind() == Tree.Kind.RECORD)
                                    selectors.add(pkg + type.getSimpleName());
                            }
                            String content = Files.readString(path);
                            URI uri = new URI("string", null, "/" + (pkg + primary.getSimpleName())
                                .replace('.', '/') + ".java", null);
                            units.add(new SimpleJavaFileObject(uri, JavaFileObject.Kind.SOURCE) {
                                @Override public CharSequence getCharContent(boolean ignoreErrors) { return content; }
                            });
                        }
                    }
                }
            }
            if (units.isEmpty()) throw new IllegalArgumentException("No Java source files");
            var options = List.of("--release", "21", "-encoding", "UTF-8", "-proc:none",
                "-classpath", args[4], "-d", args[3]);
            boolean ok = compiler.getTask(null, manager, null, options, null, units).call();
            if (!ok) System.exit(1);
            Files.write(Path.of(args[5]), selectors);
        }
    }
}
