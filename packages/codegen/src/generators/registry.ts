import type { ServiceModel } from '../ir/model.js';
import type { GeneratedFile, Generator, GeneratorContext } from './generator.js';

export class GeneratorRegistry {
  private readonly generators: Generator[] = [];

  public register(generator: Generator): void {
    this.generators.push(generator);
  }

  public registerMany(generators: Generator[]): void {
    for (const generator of generators) {
      this.register(generator);
    }
  }

  public runAll(model: ServiceModel, context: GeneratorContext): GeneratedFile[] {
    const generatedFiles: GeneratedFile[] = [];
    for (const generator of this.generators) {
      generatedFiles.push(...generator.generate(model, context));
    }
    return generatedFiles;
  }
}
