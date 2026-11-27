/* Motor congelado — copiado do MVP validado. Não alterar regras aqui. */
"use strict";

const KEY = "aurora-v3";
const PROFILE_KEY = "aurora-v0-perfil";
const SESSION_KEY = "aurora-v0-sessao";
const SEQUENCIA = ["A1","A2","A3","A4","A5","B1","B2","B3","B4"];

const LOGOS = (extra = "") => `<svg class="logos ${extra}" viewBox="0 0 32 32" aria-hidden="true">
  <path class="logos-body" d="M16 2.5 C21 9 24 13 24 17.8 A8 8 0 1 1 8 17.8 C8 13 11 9 16 2.5 Z" fill="currentColor"/>
  <path class="logos-spark" d="M16 11.5 l2.6 4.1 L16 19.7 l-2.6 -4.1 Z" fill="var(--highlight)"/>
  <path d="M12.8 23.2 c1.9 1.3 4.5 1.3 6.4 0" fill="none" stroke="var(--surface)" stroke-width="1.6" stroke-linecap="round"/>
</svg>`;

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

const DOMINIOS = {
  economia: { id: "economia", nome: "Economia", escopo: "tarifas, bancos, linhas de ônibus" },
  educacao: { id: "educacao", nome: "Educação", escopo: "turmas, uniformes, clubes, escolas" },
  saude:    { id: "saude", nome: "Saúde", escopo: "pacientes, clínicas, sono, infecções" }
};

const CONCEITOS = {
  amostragem:       { id: "amostragem", nome: "amostragem", definicao: "escolha de quem representa um grupo", dominiosAplicaveis: ["economia","educacao","saude"], grauContestacao: "baixo" },
  contextoProducao: { id: "contextoProducao", nome: "contexto de produção", definicao: "condição em que o dado foi produzido", dominiosAplicaveis: ["economia","educacao","saude"], grauContestacao: "baixo" },
  causalidade:      { id: "causalidade", nome: "causalidade", definicao: "produção de um efeito por uma causa", dominiosAplicaveis: ["economia","saude","educacao"], grauContestacao: "médio" },
  variavelConfusao: { id: "variavelConfusao", nome: "variável de confusão", definicao: "terceiro fator que explica duas medidas", dominiosAplicaveis: ["economia","saude","educacao"], grauContestacao: "baixo" },
  direcaoTemporal:  { id: "direcaoTemporal", nome: "direção temporal", definicao: "ordem entre causa e efeito", dominiosAplicaveis: ["economia","saude","educacao"], grauContestacao: "baixo" }
};

const COMPETENCIAS = {
  amostragem: {
    id: "amostragem", nome: "Avaliar amostragem", operacao: "avaliar", objeto: "amostragem",
    criterio: "representação vem antes de tamanho", contextoTransferencia: ["economia","educacao","saude"], requer: []
  },
  correlacao: {
    id: "correlacao", nome: "Distinguir correlação de causalidade", operacao: "distinguir", objeto: "correlação vs causalidade",
    criterio: "direção + confusão + intervenção", contextoTransferencia: ["economia","saude","educacao"], requer: ["amostragem"]
  }
};

const CRITERIOS = {
  amostragem: { competenciaId: "amostragem", tiposExigidos: ["verificação","transferência","contraexemplo","recuperação"], dominiosMinimos: 2, intervalo: "sem nova exposição ao mesmo conteúdo", producaoParaTransferido: true },
  correlacao: { competenciaId: "correlacao", tiposExigidos: ["verificação","transferência","contraexemplo","recuperação"], dominiosMinimos: 2, intervalo: "sem nova exposição ao mesmo conteúdo", producaoParaTransferido: false }
};

const PROGRESSOES = {
  amostragem: { competenciaId: "amostragem", cenas: ["A1","A2","A3","A4","A5"], dimensoesVariadas: ["domínio","superfície","tipo"], criterioConclusao: "A4" },
  correlacao: { competenciaId: "correlacao", cenas: ["B1","B2","B3","B4"], dimensoesVariadas: ["domínio","superfície","tipo"], criterioConclusao: "B4" }
};

const ALEGOES = {
  alegA1: { id: "alegA1", proposicao: "“90% dos clientes de um banco apoiam a nova tarifa. Portanto, a cidade apoia a tarifa.”", modalidade: "interpretação", dominio: "economia", contextoEnunciacao: "pesquisa internamente" },
  alegA2: { id: "alegA2", proposicao: "“Uma escola entrevistou 20 alunos de uma única turma e concluiu: 80% dos alunos da escola querem mudar o uniforme.”", modalidade: "interpretação", dominio: "educacao", contextoEnunciacao: "pesquisa escolar" },
  alegA3: { id: "alegA3", proposicao: "“1.200 pacientes de uma mesma clínica responderam: 85% apoiam o novo horário. Logo, o serviço agrada a cidade.”", modalidade: "interpretação", dominio: "saude", contextoEnunciacao: "pesquisa de serviço" },
  alegA4: { id: "alegA4", proposicao: "“Foram sorteados 70 moradores a partir da lista completa de residências da cidade, e 70% apoiam a mudança de linha. Portanto, a cidade apoia.”", modalidade: "interpretação", dominio: "economia", contextoEnunciacao: "pesquisa com sorteio" },
  alegA5: { id: "alegA5", proposicao: "“Um conselho ouviu 15 alunos do clube de robótica e concluiu: a escola toda quer mais aulas de tecnologia.”", modalidade: "interpretação", dominio: "educacao", contextoEnunciacao: "conselho de turma" },
  alegB1: { id: "alegB1", proposicao: "“Em 30 cidades, quanto mais agências bancárias, maior a renda média. Há associação entre bancos e renda.”", modalidade: "interpretação", dominio: "economia", contextoEnunciacao: "comparação entre cidades" },
  alegB2: { id: "alegB2", proposicao: "“Quem dorme menos de seis horas tem mais infecções; portanto, dormir pouco causa infecção.”", modalidade: "interpretação", dominio: "saude", contextoEnunciacao: "observação de 200 pessoas" },
  alegB3: { id: "alegB3", proposicao: "“Em cinco cidades, bancos foram abertos e a renda não mudou. Nessas cidades, abrir bancos não aumentou a renda.”", modalidade: "interpretação", dominio: "economia", contextoEnunciacao: "intervenção em cinco cidades" },
  alegB4: { id: "alegB4", proposicao: "“Escolas com mais computadores têm notas maiores; comprar computadores vai melhorar as notas.”", modalidade: "interpretação", dominio: "educacao", contextoEnunciacao: "comparação entre 50 escolas" }
};

const EVIDENCIAS = {
  evA1: { id: "evA1", descricao: "12 clientes de uma única agência, 90% a favor. Limitação: só clientes, só uma agência e forma de escolha não informada.", tipo: "observacional", contextoProducao: "agência única", limitacoes: ["clientes", "agência única", "escolha não informada"] },
  evA2: { id: "evA2", descricao: "20 alunos de uma turma. Limitação: uma turma tem composição parecida; outras turmas não foram ouvidas.", tipo: "observacional", contextoProducao: "turma única", limitacoes: ["turma única", "outras turmas ausentes"] },
  evA3: { id: "evA3", descricao: "1.200 pacientes de uma clínica. Limitação: número grande, mas composição única — quem procura aquela clínica já tem característica comum.", tipo: "observacional", contextoProducao: "clínica única", limitacoes: ["composição única", "ausência de não-procurantes"] },
  evA4: { id: "evA4", descricao: "70 moradores sorteados da lista completa de residências; 70% a favor. Limitação: a lista pode estar desatualizada e a taxa de resposta não foi informada.", tipo: "observacional", contextoProducao: "sorteio a partir da lista", limitacoes: ["lista desatualizada", "resposta não informada"] },
  evA5: { id: "evA5", descricao: "15 alunos que frequentam o clube. Limitação: interesse voluntário não é escolha representativa.", tipo: "observacional", contextoProducao: "clube voluntário", limitacoes: ["interesse voluntário"] },
  evB1: { id: "evB1", descricao: "30 cidades com associação entre número de bancos e renda. Limitação: não informa qual veio primeiro nem se há terceira variável.", tipo: "observacional", contextoProducao: "comparação entre cidades", limitacoes: ["direção ausente", "terceira variável"] },
  evB2: { id: "evB2", descricao: "200 pessoas. Limitação: quem dorme menos trabalha em turnos com mais contato — ocupação é confusão possível.", tipo: "observacional", contextoProducao: "observação de sono e infecção", limitacoes: ["ocupação", "contato"] },
  evB3: { id: "evB3", descricao: "Em cinco cidades, bancos foram abertos e a renda ficou estável. Limitação: intervenção observada em contexto específico.", tipo: "intervencional", contextoProducao: "abertura de bancos", limitacoes: ["contexto específico"] },
  evB4: { id: "evB4", descricao: "50 escolas; ao separar por renda familiar, a associação desaparece. Limitação: depende de como a renda foi medida.", tipo: "observacional", contextoProducao: "comparação com renda", limitacoes: ["medição da renda"] }
};

const INFERENCIAS = {
  infA1: { id: "infA1", descricao: "Indutiva — dos 12 clientes para a cidade. Suposição oculta: clientes daquela agência representam os moradores. Força: fraca.", tipo: "indutiva", premissas: ["evA1"], conclusaoId: "alegA1", suposicao: "clientes representam a cidade", forca: "fraca" },
  infA2: { id: "infA2", descricao: "Indutiva — da turma para a escola. Suposição: uma turma representa o conjunto das turmas. Força: fraca.", tipo: "indutiva", premissas: ["evA2"], conclusaoId: "alegA2", suposicao: "turma representa a escola", forca: "fraca" },
  infA3: { id: "infA3", descricao: "Estatística — quantidade compensaria composição. Suposição: mais gente basta. Força: fraca.", tipo: "estatística", premissas: ["evA3"], conclusaoId: "alegA3", suposicao: "tamanho basta", forca: "fraca" },
  infA4: { id: "infA4", descricao: "Indutiva — da amostra sorteada para a cidade. Suposição: a lista cobre os moradores e o sorteio foi aleatório. Força: adequada, com ressalva.", tipo: "indutiva", premissas: ["evA4"], conclusaoId: "alegA4", suposicao: "lista cobre os moradores", forca: "adequada" },
  infA5: { id: "infA5", descricao: "Do clube para a escola. Suposição: quem procura o clube representa quem não procura. Força: fraca.", tipo: "indutiva", premissas: ["evA5"], conclusaoId: "alegA5", suposicao: "clube representa a escola", forca: "fraca" },
  infB1: { id: "infB1", descricao: "Descritiva — associar duas medidas observadas. Suposição: as medidas são comparáveis entre cidades. Força: adequada para associar, insuficiente para causar.", tipo: "descritiva", premissas: ["evB1"], conclusaoId: "alegB1", suposicao: "associação observada", forca: "adequada" },
  infB2: { id: "infB2", descricao: "Causal. Suposição: ausência de confusão por ocupação. Força: fraca.", tipo: "causal", premissas: ["evB2"], conclusaoId: "alegB2", suposicao: "sem confusão por ocupação", forca: "fraca" },
  infB3: { id: "infB3", descricao: "Dedutiva — se abrir bancos bastasse, a renda mudaria; abriu e a renda ficou igual; logo, nesses casos não bastou. Força: forte.", tipo: "dedutiva", premissas: ["evB3"], conclusaoId: "alegB3", suposicao: "intervenção foi adequada", forca: "forte" },
  infB4: { id: "infB4", descricao: "Estatística → causal. Suposição: renda não é confusão. Força: fraca.", tipo: "estatística", premissas: ["evB4"], conclusaoId: "alegB4", suposicao: "renda não confunde", forca: "fraca" }
};

const CONTRAEXEMPLOS = {
  cxA1: { id: "cxA1", descricao: "Se os 12 fossem escolhidos pelo gerente ou viessem todos do mesmo bairro, a resposta não valeria para a cidade.", generalizacaoAlvo: "12 representam a cidade", dominio: "economia", razaoViolacao: "composição única" },
  cxA2: { id: "cxA2", descricao: "Outras turmas poderiam ter maioria contrária sem que a pesquisa registrasse.", generalizacaoAlvo: "uma turma representa a escola", dominio: "educacao", razaoViolacao: "outras turmas ausentes" },
  cxA3: { id: "cxA3", descricao: "Moradores satisfeitos com o horário atual não procuram aquela clínica e, por isso, não aparecem na pesquisa.", generalizacaoAlvo: "tamanho compensa composição", dominio: "saude", razaoViolacao: "ausência de não-procurantes" },
  cxA4: { id: "cxA4", descricao: "Se a lista deixou de fora moradores sem residência registrada, o sorteio não cobre a cidade.", generalizacaoAlvo: "lista completa garante representação", dominio: "economia", razaoViolacao: "cobertura da lista" },
  cxA5: { id: "cxA5", descricao: "Alunos que não frequentam o clube podem priorizar outras matérias.", generalizacaoAlvo: "interesse voluntário representa a escola", dominio: "educacao", razaoViolacao: "voluntariedade" },
  cxB1: { id: "cxB1", descricao: "Se a renda subiu antes e os bancos vieram depois, a associação continua, mas a seta se inverte.", generalizacaoAlvo: "correlação prova causa", dominio: "economia", razaoViolacao: "direção temporal" },
  cxB2: { id: "cxB2", descricao: "Mudar o sono sem mudar o contato não reduziu as infecções.", generalizacaoAlvo: "associação com dano prova causa", dominio: "saude", razaoViolacao: "variável de confusão" },
  cxB3: { id: "cxB3", descricao: "Cidades onde a renda já vinha subindo antes da abertura mostram que a ordem não prova produção.", generalizacaoAlvo: "a seta vai do número que aparece primeiro", dominio: "economia", razaoViolacao: "ordem prévia" },
  cxB4: { id: "cxB4", descricao: "Escolas com muitos computadores, mas renda baixa, não tiveram notas altas.", generalizacaoAlvo: "intervir reproduce sempre", dominio: "educacao", razaoViolacao: "renda como confusão" }
};

const CONCEPOES_ERRADAS = {
  ce12Representa:       { id: "ce12Representa", descricao: "12 pessoas já representam a cidade.", competenciaId: "amostragem", conceitoAlvo: "amostragem", contraexemploId: "cxA1" },
  ceTurmaEscola:        { id: "ceTurmaEscola", descricao: "Uma turma é a escola inteira.", competenciaId: "amostragem", conceitoAlvo: "amostragem", contraexemploId: "cxA2" },
  ceGrandeBasta:        { id: "ceGrandeBasta", descricao: "Quanto maior a amostra, melhor.", competenciaId: "amostragem", conceitoAlvo: "amostragem", contraexemploId: "cxA3" },
  ceLugarCerto:         { id: "ceLugarCerto", descricao: "Sortear de qualquer lista já basta, sem perguntar de onde ela veio.", competenciaId: "amostragem", conceitoAlvo: "contextoProducao", contraexemploId: "cxA4" },
  ceInteresseVoluntario:{ id: "ceInteresseVoluntario", descricao: "Interesse voluntário é amostra natural.", competenciaId: "amostragem", conceitoAlvo: "amostragem", contraexemploId: "cxA5" },
  ceCorrelacaoCausa:    { id: "ceCorrelacaoCausa", descricao: "Correlação prova causalidade.", competenciaId: "correlacao", conceitoAlvo: "causalidade", contraexemploId: "cxB1" },
  ceDanoCausa:          { id: "ceDanoCausa", descricao: "Associação com dano prova causa.", competenciaId: "correlacao", conceitoAlvo: "variavelConfusao", contraexemploId: "cxB2" },
  ceSetaPrimeiro:       { id: "ceSetaPrimeiro", descricao: "A seta vai do número que aparece primeiro, sem precisar de intervenção.", competenciaId: "correlacao", conceitoAlvo: "direcaoTemporal", contraexemploId: "cxB3" },
  ceIntervirReproduz:   { id: "ceIntervirReproduz", descricao: "Intervir no item associado sempre reproduz o resultado.", competenciaId: "correlacao", conceitoAlvo: "variavelConfusao", contraexemploId: "cxB4" }
};

const BANCOS = {
  alegacoes: [
    { id: "alegacaoClubeRobótica", texto: "A conclusão foi tirada de 15 alunos que procuraram o clube." },
    { id: "alegacaoConsenso", texto: "A conclusão foi tirada de todos os alunos da escola, com consenso." },
    { id: "alegacaoTodasTurmas", texto: "A conclusão foi tirada de uma aluna de cada turma." }
  ],
  inferencias: [
    { id: "inferenciaClubeParaEscola", texto: "Dos 15 do clube para a escola inteira." },
    { id: "inferenciaVolumeBasta", texto: "Quantidade basta para representar." },
    { id: "inferenciaNenhuma", texto: "Da escola inteira para os 15 do clube." }
  ],
  contraexemplos: [
    { id: "contraexemploForaDoClube", texto: "Alunos que não frequentam o clube podem querer outras prioridades." },
    { id: "contraexemploCorUniforme", texto: "Foram ouvidos apenas 15 alunos, então o número é pequeno." },
    { id: "contraexemploPreco", texto: "O uniforme da escola mudou no mesmo ano." }
  ],
  limitacoes: [
    { id: "limitacaoInteresseVoluntario", texto: "Interesse voluntário não é escolha representativa." },
    { id: "limitacaoCor", texto: "Foram ouvidos poucos alunos." },
    { id: "limitacaoNenhuma", texto: "A escola é grande demais para qualquer pesquisa." }
  ]
};

const CENAS = {
  A1: {
    id: "A1", tipo: "verificação", dominioSuperficie: "economia", dificuldade: "inicial", modoResposta: "escolha-justificativa",
    competenciaId: "amostragem", conceitosMobilizados: ["amostragem","contextoProducao"],
    alegacaoId: "alegA1", evidenciaIds: ["evA1"], inferenciaId: "infA1", contraexemploId: "cxA1", concepcaoErradaAlvoId: "ce12Representa",
    opcoes: [
      { id: "sim", texto: "Sim. 90% é uma maioria difícil de ignorar." },
      { id: "nao", texto: "Não. Clientes de uma agência não falam pela cidade." },
      { id: "naoSei", texto: "Ainda não sei" }
    ],
    justificativas: [
      { id: "tamanho", texto: "Uma maioria de 90% dificilmente aparece por acaso." },
      { id: "representacao", texto: "O modo de escolha não foi informado e clientes não são todos os moradores." },
      { id: "bancoGrande", texto: "Um banco com clientes em várias agências alcança a cidade inteira." }
    ],
    respostaEsperada: "nao", justificativaValidaId: "representacao", montagemValida: null,
    resultadoEsperado: "intermediário",
    feedbackValido: "Isso. Você olhou para quem foi perguntado antes de aceitar o número.",
    dica: "Olhe para o modo de escolha e para quem foi ouvido."
  },
  A2: {
    id: "A2", tipo: "transferência", dominioSuperficie: "educacao", dificuldade: "inicial", modoResposta: "escolha-justificativa",
    competenciaId: "amostragem", conceitosMobilizados: ["amostragem"],
    alegacaoId: "alegA2", evidenciaIds: ["evA2"], inferenciaId: "infA2", contraexemploId: "cxA2", concepcaoErradaAlvoId: "ceTurmaEscola",
    opcoes: [
      { id: "sim", texto: "Sim. 80% numa turma já mostra a tendência da escola." },
      { id: "simUniforme", texto: "Sim. O uniforme interessa a todos os alunos." },
      { id: "nao", texto: "Não. Faltam as outras turmas." },
      { id: "naoSei", texto: "Ainda não sei" }
    ],
    justificativas: [
      { id: "numeroClaro", texto: "80% é uma margem grande mesmo em uma turma só." },
      { id: "composicaoTurma", texto: "Uma turma tem composição própria; a conclusão sobre a escola precisa de outras turmas." },
      { id: "uniformeImporta", texto: "O uniforme é assunto relevante para todos os alunos." }
    ],
    respostaEsperada: "nao", justificativaValidaId: "composicaoTurma", montagemValida: null,
    resultadoEsperado: "intermediário",
    feedbackValido: "De novo. Você foi direto a quem foi perguntado.",
    dica: "A pergunta fala da escola. Quem foi ouvido?"
  },
  A3: {
    id: "A3", tipo: "contraexemplo", dominioSuperficie: "saude", dificuldade: "intermediário", modoResposta: "escolha-justificativa",
    competenciaId: "amostragem", conceitosMobilizados: ["amostragem","contextoProducao"],
    alegacaoId: "alegA3", evidenciaIds: ["evA3"], inferenciaId: "infA3", contraexemploId: "cxA3", concepcaoErradaAlvoId: "ceGrandeBasta",
    opcoes: [
      { id: "sim", texto: "Sim. 1.200 reduzem bastante o erro amostral." },
      { id: "nao", texto: "Não. 1.200 da mesma clínica não representam a cidade." },
      { id: "simClinica", texto: "Sim. Uma clínica com 1.200 pacientes atende a cidade toda." },
      { id: "naoSei", texto: "Ainda não sei" }
    ],
    justificativas: [
      { id: "maisMelhor", texto: "Com 1.200 pessoas, o erro amostral fica pequeno o bastante." },
      { id: "clinicaPublica", texto: "Sendo clínica pública, quem procura já cobre todos os bairros." },
      { id: "composicaoAntesTamanho", texto: "O tamanho reduz o erro, mas a composição continua a de quem procura aquela clínica." }
    ],
    respostaEsperada: "nao", justificativaValidaId: "composicaoAntesTamanho", montagemValida: null,
    resultadoEsperado: "forte",
    feedbackValido: "Isso. O número cresceu, mas a visão não.",
    dica: "Compare com as 12 pessoas da primeira Cena."
  },
  A4: {
    id: "A4", tipo: "recuperação", dominioSuperficie: "economia", dificuldade: "intermediário", modoResposta: "escolha-justificativa",
    competenciaId: "amostragem", conceitosMobilizados: ["amostragem","contextoProducao"],
    alegacaoId: "alegA4", evidenciaIds: ["evA4"], inferenciaId: "infA4", contraexemploId: "cxA4", concepcaoErradaAlvoId: "ceLugarCerto",
    opcoes: [
      { id: "sim", texto: "Sim. Sorteio a partir da lista completa permite generalizar, com ressalva." },
      { id: "nao", texto: "Não. Setenta pessoas são poucas para uma cidade." },
      { id: "simSemRessalva", texto: "Sim. Como é sorteio, a pesquisa não precisa de ressalva." },
      { id: "naoSei", texto: "Ainda não sei" }
    ],
    justificativas: [
      { id: "poucos", texto: "Setenta é pequeno demais, então a conclusão não vale." },
      { id: "sorteioLista", texto: "O sorteio vem da lista completa; o ponto fraco é a cobertura da lista, não o tamanho." },
      { id: "semRessalva", texto: "Sorteio aleatório elimina qualquer limitação." }
    ],
    respostaEsperada: "sim", justificativaValidaId: "sorteioLista", montagemValida: null,
    resultadoEsperado: "forte",
    feedbackValido: "Isso. Você viu que o sorteio vem da lista completa — e manteve a ressalva.",
    dica: "Olhe como as 70 pessoas foram escolhidas."
  },
  A5: {
    id: "A5", tipo: "produção", dominioSuperficie: "educacao", dificuldade: "intermediário", modoResposta: "montagem",
    competenciaId: "amostragem", conceitosMobilizados: ["amostragem","contextoProducao"],
    alegacaoId: "alegA5", evidenciaIds: ["evA5"], inferenciaId: "infA5", contraexemploId: "cxA5", concepcaoErradaAlvoId: "ceInteresseVoluntario",
    opcoes: [], justificativas: [], respostaEsperada: null, justificativaValidaId: null,
    montagemValida: ["alegacaoClubeRobótica","inferenciaClubeParaEscola","contraexemploForaDoClube","limitacaoInteresseVoluntario"],
    resultadoEsperado: "transferido",
    feedbackValido: "Você montou a cadeia completa em outro domínio. Competência transferida.",
    dica: "Escolha a peça que mostra quem ficou de fora e por quê."
  },
  B1: {
    id: "B1", tipo: "verificação", dominioSuperficie: "economia", dificuldade: "inicial", modoResposta: "escolha-justificativa",
    competenciaId: "correlacao", conceitosMobilizados: ["causalidade","direcaoTemporal"],
    alegacaoId: "alegB1", evidenciaIds: ["evB1"], inferenciaId: "infB1", contraexemploId: "cxB1", concepcaoErradaAlvoId: "ceCorrelacaoCausa",
    opcoes: [
      { id: "simCausa", texto: "Sim. Associação forte já autoriza dizer que bancos aumentam a renda." },
      { id: "sim", texto: "Sim. A frase fica na associação; não afirma que abrir bancos aumenta a renda." },
      { id: "naoInutil", texto: "Não. Sem causa, a associação não diz nada." },
      { id: "naoSei", texto: "Ainda não sei" }
    ],
    justificativas: [
      { id: "causaDireta", texto: "Como as duas crescem juntas, a seta vai dos bancos para a renda." },
      { id: "semDados", texto: "Trinta cidades são poucas para perceber qualquer associação." },
      { id: "associacaoSemCausa", texto: "Associação observada é compatível com os dados; a palavra 'causa' ficou de fora." }
    ],
    respostaEsperada: "sim", justificativaValidaId: "associacaoSemCausa", montagemValida: null,
    resultadoEsperado: "intermediário",
    feedbackValido: "Isso. Você aceitou a associação sem transformá-la em causa.",
    dica: "Repare no verbo da conclusão: associação ou causa?"
  },
  B2: {
    id: "B2", tipo: "transferência", dominioSuperficie: "saude", dificuldade: "inicial", modoResposta: "escolha-justificativa",
    competenciaId: "correlacao", conceitosMobilizados: ["causalidade","variavelConfusao"],
    alegacaoId: "alegB2", evidenciaIds: ["evB2"], inferenciaId: "infB2", contraexemploId: "cxB2", concepcaoErradaAlvoId: "ceDanoCausa",
    opcoes: [
      { id: "sim", texto: "Sim. O estudo acompanhou 200 pessoas." },
      { id: "simAtendimento", texto: "Sim. Quem dorme pouco procura mais atendimento." },
      { id: "nao", texto: "Não. O turno com mais contato é confusão possível." },
      { id: "naoSei", texto: "Ainda não sei" }
    ],
    justificativas: [
      { id: "danoCausa", texto: "Associação com dano já completa a prova de causa." },
      { id: "confusaoOcupacao", texto: "Ocupação pode explicar as duas medidas; o sono é só o item associado." },
      { id: "poucasPessoas", texto: "Duzentas pessoas não bastam para falar de infecção." }
    ],
    respostaEsperada: "nao", justificativaValidaId: "confusaoOcupacao", montagemValida: null,
    resultadoEsperado: "intermediário",
    feedbackValido: "Mesma estrutura, outro domínio.",
    dica: "Quem dorme pouco também tem mais contato?"
  },
  B3: {
    id: "B3", tipo: "contraexemplo", dominioSuperficie: "economia", dificuldade: "intermediário", modoResposta: "escolha-justificativa",
    competenciaId: "correlacao", conceitosMobilizados: ["causalidade","direcaoTemporal"],
    alegacaoId: "alegB3", evidenciaIds: ["evB3"], inferenciaId: "infB3", contraexemploId: "cxB3", concepcaoErradaAlvoId: "ceSetaPrimeiro",
    opcoes: [
      { id: "sim", texto: "Sim. Nessas cidades, abrir bancos não reproduziu o efeito." },
      { id: "nao", texto: "Não. A associação original já provava que bastava." },
      { id: "simAmplo", texto: "Sim. Agora sabemos que bancos nunca importam." },
      { id: "naoSei", texto: "Ainda não sei" }
    ],
    justificativas: [
      { id: "associacaoBasta", texto: "A associação original já era prova suficiente." },
      { id: "contextoQualquer", texto: "Cinco cidades bastam para valer em qualquer lugar." },
      { id: "intervencaoRefina", texto: "A associação pode existir; a intervenção não a reproduziu aqui." }
    ],
    respostaEsperada: "sim", justificativaValidaId: "intervencaoRefina", montagemValida: null,
    resultadoEsperado: "forte",
    feedbackValido: "Isso. Você usou a intervenção para limitar a regra sem apagar a associação.",
    dica: "O que mudou quando os bancos foram abertos?"
  },
  B4: {
    id: "B4", tipo: "recuperação", dominioSuperficie: "educacao", dificuldade: "intermediário", modoResposta: "escolha-justificativa",
    competenciaId: "correlacao", conceitosMobilizados: ["causalidade","variavelConfusao"],
    alegacaoId: "alegB4", evidenciaIds: ["evB4"], inferenciaId: "infB4", contraexemploId: "cxB4", concepcaoErradaAlvoId: "ceIntervirReproduz",
    opcoes: [
      { id: "sim", texto: "Sim. Cinquenta escolas é amostra robusta, então comprar ajuda." },
      { id: "nao", texto: "Não. Renda familiar explica as duas medidas." },
      { id: "simParcial", texto: "Sim. Mesmo com renda, computadores ajudam um pouco." },
      { id: "naoSei", texto: "Ainda não sei" }
    ],
    justificativas: [
      { id: "rendaConfusao", texto: "Ao separar por renda, a diferença some; renda é confusão." },
      { id: "comprarBasta", texto: "Comprar computadores resolve, pois a associação era forte." },
      { id: "medicaoRenda", texto: "A renda foi mal medida, então o dado não serve." }
    ],
    respostaEsperada: "nao", justificativaValidaId: "rendaConfusao", montagemValida: null,
    resultadoEsperado: "forte",
    feedbackValido: "Critério reconstruído: direção, confusão e intervenção.",
    dica: "O que aconteceu quando separaram por renda?"
  }
};

const LIVRO = {
  id: "como-ler-afirmacoes",
  titulo: "Como ler afirmações",
  subtitulo: "Um livro piloto sobre amostragem e causalidade",
  capitulos: [
    {
      id: "cap1", numero: "Capítulo 1", titulo: "Quem foi ouvido?", competenciaId: "amostragem", cenas: ["A1","A2","A3","A4","A5"],
      resumo: "Antes do número: quem respondeu e como foi escolhido.",
      paragrafos: [
        "Uma porcentagem não diz de onde veio. Antes de aceitar que 90% apoiam alguma coisa, pergunte quem respondeu e como essas pessoas foram escolhidas.",
        "Amostragem é o nome dessa escolha. Uma amostra serve para falar de um grupo maior quando quem foi ouvido se parece com esse grupo e quando o modo de escolha não favorece só um lado.",
        "Contexto de produção é a condição em que o dado apareceu. Clientes de uma agência, alunos de uma turma e pacientes de uma clínica não são o mesmo que moradores da cidade, escola inteira ou serviço público.",
        "Tamanho ajuda, mas não corrige composição. Mil pessoas de um mesmo lugar podem errar a previsão sobre todos; setenta sorteados de uma lista completa podem acertar — com ressalva.",
        "Contraexemplo é um caso que quebra a generalização. Se quem ficou de fora teria respondido diferente, a conclusão não estava garantida."
      ],
      destaque: { titulo: "Regra do capítulo", texto: "Representação vem antes de tamanho." }
    },
    {
      id: "cap2", numero: "Capítulo 2", titulo: "Quando duas coisas andam juntas", competenciaId: "correlacao", cenas: ["B1","B2","B3","B4"],
      resumo: "Associação é real, mas não prova, sozinha, uma causa.",
      paragrafos: [
        "Ver duas medidas crescerem juntas é uma associação. Ela é útil para descrever o que foi observado — mas não responde, sozinha, se uma produziu a outra.",
        "Causalidade é produção: mudar uma coisa muda a outra. Para afirmar isso, examine a direção (qual veio primeiro) e um terceiro fator que possa explicar as duas medidas.",
        "Variável de confusão é esse terceiro fator. Se quem dorme pouco também trabalha em turnos com mais contato, a ocupação pode explicar tanto o sono quanto as infecções.",
        "Intervenção é o teste mais forte. Quando bancos foram abertos em cinco cidades, a renda não mudou. Isso limita a regra sem apagar a associação vista em trinta cidades.",
        "Assim como na amostragem, o contraexemplo importa: um caso em que a associação existe, mas o efeito não aparece, mostra que a seta não estava provada."
      ],
      destaque: { titulo: "Critério do capítulo", texto: "Direção + confusão + intervenção." }
    },
    {
      id: "cap3", numero: "Capítulo 3", titulo: "E os temas?", competenciaId: null, cenas: [],
      resumo: "Como o conteúdo de um tema entra sem virar teste de opinião.",
      paragrafos: [
        "Este livro não avalia opinião política. Ele treina uma forma de ler afirmações que serve para qualquer tema — comunismo, liberalismo, democracia, tarifas ou uniformes.",
        "Em livros futuros, o tema entra como texto de ensino. A Cena continua perguntando a mesma coisa: a conclusão foi tirada dos dados apresentados?",
        "Aqui, a nota nunca é pela concordância. É pelo raciocínio: quem foi ouvido, o que foi medido e o que a evidência autoriza dizer."
      ],
      destaque: { titulo: "Limite do app", texto: "Conteúdo se aprende; raciocínio é o que se mede." }
    }
  ]
};

const GLOSS = {
  "fato": { def: "Algo que aconteceu ou existe e pode ser checado com evidências.", ex: "Ex.: \"o índice de preços subiu em outubro\" pode ser conferido em registros oficiais." },
  "opinião": { def: "Julgamento pessoal sobre algo. Pode ser bem fundamentada, mas não se verifica do mesmo jeito que um fato.", ex: "Ex.: \"este governo foi o melhor\" é uma opinião." },
  "dado": { def: "Informação medida e registrada, geralmente em forma de número.", ex: "Um dado sempre levanta perguntas: quem mediu, quando e como." },
  "fonte": { def: "De onde vem uma informação: uma pessoa, um documento, uma pesquisa ou uma instituição.", ex: "Ex.: um relatório oficial é uma fonte diferente de um post sem autor." },
  "conflito de interesse": { def: "Situação em que quem fala se beneficia com o que diz.", ex: "Ex.: uma empresa avaliando o próprio produto." },
  "viés": { def: "Inclinação que distorce o julgamento sem que a pessoa perceba.", ex: "Ex.: procurar só notícias que confirmam o que já pensamos." },
  "amostra": { def: "Parte de um grupo usada para estimar o todo.", ex: "Se a amostra for pequena ou mal escolhida, o resultado engana." },
  "correlação": { def: "Quando duas coisas acontecem juntas.", ex: "Correlação não prova que uma causa a outra." },
  "causalidade": { def: "Quando uma coisa realmente causa outra.", ex: "Para provar causalidade, não basta uma coincidência." },
  "generalização": { def: "Concluir sobre todos a partir de poucos casos.", ex: "Ex.: \"conheço dois casos, então todos são iguais\"." },
  "argumento": { def: "Conjunto de razões que levam a uma conclusão.", ex: "Um bom argumento mostra como as razões levam à conclusão." },
  "apelo à emoção": { def: "Tentar convencer pelo medo, raiva ou pena, em vez de provas.", ex: "Ex.: \"se você não concordar, vai perder tudo\"." },
  "amostragem": { def: "Escolha de quem representa um grupo.", ex: "Representação vem antes de tamanho." },
  "contexto de produção": { def: "Condição em que o dado foi produzido.", ex: "Clientes de uma agência não são moradores da cidade." },
  "variável de confusão": { def: "Terceiro fator que pode explicar duas medidas ao mesmo tempo.", ex: "A ocupação pode explicar sono e infecção." },
  "direção temporal": { def: "Ordem entre causa e efeito.", ex: "Se a renda subiu antes, a seta pode se inverter." },
  "contraexemplo": { def: "Caso que quebra uma generalização.", ex: "Quem ficou de fora pode ter respondido diferente." }
};

const EXTRA = [
  ["Economia básica","ECONOMIA"], ["Instituições","ESTADO"], ["História do Brasil","HISTÓRIA"],
  ["Ciência política","POLÍTICA"], ["Teoria política","TEORIA"], ["Filosofia política","FILOSOFIA"],
  ["Relações internacionais","MUNDO"], ["Direito e Estado","DIREITO"], ["Mercado e concorrência","MERCADO"],
  ["Inflação e juros","JUROS"], ["Orçamento público","ORÇAMENTO"], ["Eleições e voto","ELEIÇÕES"],
  ["Democracia","DEMOCRACIA"], ["Liberdade e igualdade","LIBERDADE"], ["Teoria da justiça","JUSTIÇA"],
  ["Sociedade civil","SOCIEDADE"], ["Mídia e desinformação","MÍDIA"], ["Estatística para leigos","DADOS"],
  ["Pensamento crítico","PENSAR"], ["Lógica básica","LÓGICA"], ["Retórica e debate","RETÓRICA"],
  ["Constituição","LEIS"], ["Federalismo","FEDERAÇÃO"], ["Poderes do Estado","PODERES"],
  ["Direitos humanos","DIREITOS"], ["Guerra e paz","PAZ"], ["Comércio internacional","COMÉRCIO"],
  ["Dinheiro e bancos","DINHEIRO"], ["Trabalho e renda","TRABALHO"], ["Cidades e políticas públicas","CIDADES"],
  ["Política econômica","FISCAL"], ["Desigualdade e renda","RENDA"], ["Meio ambiente e sociedade","AMBIENTE"],
  ["Saúde pública","SAÚDE"], ["Educação e políticas","EDUCAÇÃO"], ["Segurança pública","SEGURANÇA"],
  ["Tecnologia e sociedade","TECNOLOGIA"], ["Cultura e identidade","CULTURA"], ["Religião e Estado","RELIGIÃO"]
];

const PALETTE = ["#8C3B3B","#2E4A6B","#B7791F","#5B4B8A","#3F6B4F","#7A3E55","#2F5D50","#6B4F2A","#34556B","#6B3A3A"];
const BOOKS = [
  { id: "piloto", title: LIVRO.titulo, spine: "COMO LER AFIRMAÇÕES", color: "#2F5D50", status: "Disponível",
    desc: LIVRO.subtitulo, aulas: LIVRO.capitulos.map((c, i) => ({ t: `${c.numero} · ${c.titulo}`, paras: c.paragrafos, capId: c.id })) },
  ...EXTRA.map(([title, spine], i) => ({
    id: "extra-" + i, title, spine, color: PALETTE[i % PALETTE.length], status: "Em preparação",
    desc: "Este tema ainda não tem texto revisado.", aulas: []
  }))
];

/* ------------------------- Funções do motor ------------------------- */

function estadoInicial() {
  const e = (competenciaId) => ({ competenciaId, nivel: "não iniciado", forca: null, ultimaAtivacao: null, proximaAtivacao: null, concepcoesErradas: [], tiposValidos: [] });
  return { schema: 1, aprendiz: { id: "local", estados: { amostragem: e("amostragem"), correlacao: e("correlacao") }, desempenhos: [] } };
}

function isValido(d) { return ["intermediário", "forte", "transferido"].includes(d.resultadoQualitativo); }

function dimsAusentes() { return { E: "ausente", I: "ausente", J: "ausente", L: "ausente", C: "ausente", T: "ausente", P: "ausente" }; }

function dimsValidasPara(tipo) {
  const base = { E: "adequado", I: "adequado", J: "adequado", L: "adequado", C: "adequado", T: "ausente", P: "ausente" };
  if (tipo === "transferência") return { ...base, T: "adequado" };
  if (tipo === "contraexemplo") return { ...base, C: "robusto" };
  if (tipo === "recuperação") return { E: "robusto", I: "robusto", J: "robusto", L: "robusto", C: "robusto", T: "adequado", P: "ausente" };
  if (tipo === "produção") return { E: "robusto", I: "adequado", J: "robusto", L: "robusto", C: "robusto", T: "robusto", P: "robusto" };
  return base;
}

function proximaCena(competenciaId, state) {
  for (const id of PROGRESSOES[competenciaId].cenas) {
    const ok = state.aprendiz.desempenhos.some((d) => d.cenaId === id && isValido(d));
    if (!ok) return id;
  }
  return null;
}

function criterioCompleto(estado, state) {
  const necessarios = CRITERIOS[estado.competenciaId].tiposExigidos;
  if (!necessarios.every((t) => estado.tiposValidos.includes(t))) return false;
  const dominios = new Set(state.aprendiz.desempenhos.filter((d) => d.competenciaId === estado.competenciaId && isValido(d)).map((d) => d.dominio));
  return dominios.size >= CRITERIOS[estado.competenciaId].dominiosMinimos;
}

function avaliar(cena, resposta, state) {
  const seq = state.aprendiz.desempenhos.filter((d) => d.cenaId === cena.id).length + 1;
  const base = {
    id: "D-" + cena.id + "-" + seq,
    cenaId: cena.id, competenciaId: cena.competenciaId, tipo: cena.tipo,
    dominio: cena.dominioSuperficie, contexto: "guiado", data: new Date().toISOString()
  };

  if (resposta.opcao === "naoSei") {
    return { ...base, resultadoQualitativo: "neutro", dims: dimsAusentes(), transferencia: false, concepcaoErradaId: null };
  }

  if (cena.modoResposta === "montagem") {
    const esperado = cena.montagemValida.join("|");
    const recebido = (resposta.montagem || []).join("|");
    if (recebido !== esperado) {
      return { ...base, resultadoQualitativo: "fraco", dims: { ...dimsValidasPara(cena.tipo), P: "fraco" }, transferencia: false, concepcaoErradaId: null };
    }
    return { ...base, resultadoQualitativo: cena.resultadoEsperado, dims: dimsValidasPara(cena.tipo), transferencia: true, concepcaoErradaId: null };
  }

  if (resposta.opcao !== cena.respostaEsperada) {
    return { ...base, resultadoQualitativo: "fraco", dims: { ...dimsAusentes(), I: "fraco", J: "fraco" }, transferencia: false, concepcaoErradaId: cena.concepcaoErradaAlvoId };
  }

  if (resposta.justificativaId !== cena.justificativaValidaId) {
    return { ...base, resultadoQualitativo: "fraco", dims: { ...dimsValidasPara(cena.tipo), J: "fraco" }, transferencia: false, concepcaoErradaId: null };
  }

  return {
    ...base,
    resultadoQualitativo: cena.resultadoEsperado,
    dims: dimsValidasPara(cena.tipo),
    transferencia: cena.tipo === "transferência",
    concepcaoErradaId: cena.tipo === "contraexemplo" ? cena.concepcaoErradaAlvoId : null
  };
}

function aplicarTransicao(d, state) {
  const e = state.aprendiz.estados[d.competenciaId];

  if (d.concepcaoErradaId) {
    let ce = e.concepcoesErradas.find((c) => c.id === d.concepcaoErradaId);
    if (!ce) { ce = { id: d.concepcaoErradaId, corrigida: false }; e.concepcoesErradas.push(ce); }
    if (isValido(d)) ce.corrigida = true;
  }

  if (!isValido(d)) return;

  if (!e.tiposValidos.includes(d.tipo)) e.tiposValidos.push(d.tipo);
  e.ultimaAtivacao = d.data;

  if (d.resultadoQualitativo === "intermediário") {
    if (e.nivel === "não iniciado" && d.tipo === "verificação") { e.nivel = "em formação"; e.forca = "fraca"; }
    else if (e.nivel === "em formação" && d.transferencia) { e.nivel = "em desenvolvimento"; e.forca = "media"; }
  }

  if (d.resultadoQualitativo === "forte") {
    if (d.tipo === "contraexemplo") return;
    if (d.tipo === "recuperação" && criterioCompleto(e, state)) {
      e.nivel = "firme"; e.forca = "forte"; e.proximaAtivacao = "pendente";
    }
  }

  if (d.resultadoQualitativo === "transferido" && e.nivel === "firme" && e.proximaAtivacao === "pendente") {
    e.nivel = "transferido"; e.forca = "forte"; e.proximaAtivacao = null;
  }
}
